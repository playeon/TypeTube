import net from "node:net";
import { EventEmitter } from "node:events";
import { FRAME_HEADER_SIZE, NeatIntent, ORIGIN_GENERIC, encodePingFrame, encodePongFrame, encodeRpcFrame, isAllowedOrigin, isNeatPack, pack, readTraceId, unpack, encodeNeatFrame, } from "./neatpack.js";
const MAX_PAYLOAD_SIZE = 16 * 1024 * 1024;
function makeCodedError(message, code, extra) {
    const err = new Error(message);
    err.code = code;
    if (extra)
        Object.assign(err, extra);
    return err;
}
function decodePayload(payload) {
    if (!payload || payload.length === 0)
        return null;
    if (isNeatPack(payload)) {
        return unpack(payload);
    }
    const first = payload[0];
    if (first === 0x7B /* { */ || first === 0x5B /* [ */) {
        try {
            return JSON.parse(payload.toString("utf8"));
        }
        catch {
            /* fall through to utf8 string */
        }
    }
    return payload.toString("utf8");
}
function parseUrlTarget(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        return {
            host: parsed.hostname || undefined,
            port: parsed.port ? parseInt(parsed.port, 10) : undefined,
        };
    }
    catch {
        return {};
    }
}
export class NeatClient extends EventEmitter {
    host;
    port;
    origin;
    timeoutMs;
    connectTimeoutMs;
    socketHandle = null;
    _connected = false;
    _closed = false;
    _readyPromise;
    _nextTraceId = 1n;
    _rxBuffer = Buffer.alloc(0);
    _pendingRpcs = new Map();
    _pendingPings = new Map();
    socket;
    constructor(config = {}, options = {}) {
        super();
        const opts = typeof config === "string" ? { ...options, url: config } : { ...config, ...options };
        let host = opts.host ?? opts.net?.host ?? "127.0.0.1";
        let port = opts.port ?? opts.net?.port ?? 3001;
        if (opts.url) {
            const parsed = parseUrlTarget(opts.url);
            if (parsed.host && !opts.host)
                host = parsed.host;
            if (parsed.port && !opts.port)
                port = parsed.port;
        }
        this.host = host;
        this.port = port;
        this.origin = opts.origin ?? ORIGIN_GENERIC;
        this.timeoutMs = opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : 30_000;
        this.connectTimeoutMs = opts.connectTimeoutMs && opts.connectTimeoutMs > 0 ? opts.connectTimeoutMs : 5_000;
        const compatSocket = new EventEmitter();
        compatSocket.destroy = () => this.close();
        compatSocket.end = () => this.close();
        this.socket = compatSocket;
        this._readyPromise = this._connect();
    }
    get isConnected() {
        return this._connected && !this._closed && this.socketHandle !== null && !this.socketHandle.destroyed;
    }
    get closed() {
        return this._closed;
    }
    ready() {
        return this._readyPromise;
    }
    _connect() {
        if (this._closed) {
            return Promise.reject(makeCodedError("Client is closed", "ECONNRESET"));
        }
        return new Promise((resolve, reject) => {
            let settled = false;
            const sock = net.createConnection({ host: this.host, port: this.port });
            this.socketHandle = sock;
            sock.setNoDelay(true);
            const connectTimer = setTimeout(() => {
                if (settled)
                    return;
                settled = true;
                sock.destroy();
                reject(makeCodedError(`Connection timed out (${this.host}:${this.port})`, "ECONNREFUSED"));
            }, this.connectTimeoutMs);
            connectTimer.unref?.();
            sock.once("connect", () => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(connectTimer);
                this._connected = true;
                resolve();
            });
            sock.on("data", (chunk) => {
                this._onData(chunk);
            });
            sock.on("error", (err) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(connectTimer);
                    const code = err.code || "ECONNREFUSED";
                    reject(makeCodedError(err.message || "TCP connect failed", code));
                    return;
                }
                if (this.listenerCount("error") > 0) {
                    this.emit("error", err);
                }
            });
            sock.on("close", () => {
                clearTimeout(connectTimer);
                this._connected = false;
                this.socketHandle = null;
                if (!settled) {
                    settled = true;
                    reject(makeCodedError("Connection closed before ready", "ECONNRESET"));
                }
                this._failAllPending("ECONNRESET", "Connection closed by server");
                this.socket.emit("close");
                this.emit("close");
            });
        });
    }
    _onData(chunk) {
        if (!chunk || chunk.length === 0)
            return;
        this._rxBuffer = this._rxBuffer.length === 0 ? chunk : Buffer.concat([this._rxBuffer, chunk]);
        let offset = 0;
        const buf = this._rxBuffer;
        while (offset + FRAME_HEADER_SIZE <= buf.length) {
            const origin = buf.readUInt32BE(offset);
            if (!isAllowedOrigin(origin)) {
                offset++;
                continue;
            }
            const intent = buf[offset + 4];
            const payloadLen = buf.readUInt32BE(offset + 5);
            if (payloadLen > MAX_PAYLOAD_SIZE) {
                offset++;
                continue;
            }
            const total = FRAME_HEADER_SIZE + payloadLen;
            if (offset + total > buf.length) {
                break;
            }
            const traceId = readTraceId(buf, offset + 9);
            const payload = buf.subarray(offset + FRAME_HEADER_SIZE, offset + total);
            offset += total;
            this._dispatchPacket(intent, traceId, payload);
        }
        if (offset > 0) {
            this._rxBuffer = offset >= buf.length ? Buffer.alloc(0) : Buffer.from(buf.subarray(offset));
        }
    }
    _dispatchPacket(intent, traceId, payload) {
        if (intent === NeatIntent.PONG) {
            const pending = this._pendingPings.get(traceId);
            if (pending) {
                this._pendingPings.delete(traceId);
                if (pending.timer)
                    clearTimeout(pending.timer);
                pending.resolve(Math.max(0, Date.now() - pending.startedAt));
            }
            return;
        }
        if (intent === NeatIntent.PING) {
            if (this.socketHandle && !this.socketHandle.destroyed) {
                this.socketHandle.write(encodePongFrame(this.origin, traceId));
            }
            return;
        }
        if (intent === NeatIntent.GOAWAY) {
            this.emit("goaway", decodePayload(payload));
            return;
        }
        if (intent === NeatIntent.ERROR) {
            const pending = this._pendingRpcs.get(traceId);
            if (pending) {
                this._pendingRpcs.delete(traceId);
                if (pending.timer)
                    clearTimeout(pending.timer);
                let code = "RPC_ERROR";
                let message = "RPC Error";
                let step;
                const decoded = decodePayload(payload);
                if (decoded && typeof decoded === "object" && !Buffer.isBuffer(decoded)) {
                    if (typeof decoded.code === "string" && decoded.code)
                        code = decoded.code;
                    else if (typeof decoded.error === "string" && decoded.error)
                        code = decoded.error;
                    if (typeof decoded.message === "string" && decoded.message)
                        message = decoded.message;
                    else if (typeof decoded.error === "string" && decoded.error)
                        message = decoded.error;
                    if (typeof decoded.step === "number")
                        step = decoded.step;
                }
                else if (typeof decoded === "string" && decoded) {
                    message = decoded;
                }
                pending.reject(makeCodedError(message, code, step !== undefined ? { step } : undefined));
            }
            return;
        }
        if (intent === NeatIntent.RPC || intent === NeatIntent.ATOMIC_RPC) {
            const pending = this._pendingRpcs.get(traceId);
            if (pending) {
                this._pendingRpcs.delete(traceId);
                if (pending.timer)
                    clearTimeout(pending.timer);
                try {
                    pending.resolve(decodePayload(payload));
                }
                catch (err) {
                    pending.reject(err);
                }
            }
            return;
        }
        if (intent === NeatIntent.EVENT) {
            if (payload.length >= 1) {
                const nameLen = payload[0];
                if (payload.length >= 1 + nameLen) {
                    const eventName = payload.toString("utf8", 1, 1 + nameLen);
                    const eventPayload = payload.subarray(1 + nameLen);
                    this.emit(eventName, decodePayload(eventPayload));
                }
            }
        }
    }
    async invoke(method, data, opts = {}) {
        await this.ready();
        if (this._closed || !this.socketHandle || this.socketHandle.destroyed) {
            throw makeCodedError("Client is closed", "ECONNRESET");
        }
        const traceId = this._nextTraceId++;
        const timeoutMs = opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : this.timeoutMs;
        const frame = encodeRpcFrame(this.origin, traceId, method, data);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                if (this._pendingRpcs.delete(traceId)) {
                    reject(makeCodedError("RPC timed out", "RPC_TIMEOUT"));
                }
            }, timeoutMs);
            timer.unref?.();
            this._pendingRpcs.set(traceId, { resolve, reject, timer });
            try {
                this.socketHandle.write(frame);
            }
            catch (err) {
                clearTimeout(timer);
                this._pendingRpcs.delete(traceId);
                reject(makeCodedError(err?.message || "Write failed", err?.code || "ECONNRESET"));
            }
        });
    }
    async atomicInvoke(steps, opts = {}) {
        await this.ready();
        if (this._closed || !this.socketHandle || this.socketHandle.destroyed) {
            throw makeCodedError("Client is closed", "ECONNRESET");
        }
        const traceId = this._nextTraceId++;
        const timeoutMs = opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : this.timeoutMs;
        const frame = encodeNeatFrame(this.origin, NeatIntent.ATOMIC_RPC, traceId, pack(steps));
        const res = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                if (this._pendingRpcs.delete(traceId)) {
                    reject(makeCodedError("RPC timed out", "RPC_TIMEOUT"));
                }
            }, timeoutMs);
            timer.unref?.();
            this._pendingRpcs.set(traceId, { resolve, reject, timer });
            this.socketHandle.write(frame);
        });
        if (res && typeof res === "object" && res.error === "atomic_aborted") {
            throw makeCodedError(res.message || "ATOMIC_RPC aborted", "atomic_aborted", {
                ...(res.step !== undefined ? { step: res.step } : {}),
                details: res,
            });
        }
        return res;
    }
    async ping(timeoutMs = 5000) {
        await this.ready();
        if (this._closed || !this.socketHandle || this.socketHandle.destroyed) {
            throw makeCodedError("Client is closed", "ECONNRESET");
        }
        const traceId = this._nextTraceId++;
        const tMs = timeoutMs > 0 ? timeoutMs : 5000;
        const frame = encodePingFrame(this.origin, traceId);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                if (this._pendingPings.delete(traceId)) {
                    reject(makeCodedError("Ping timed out", "RPC_TIMEOUT"));
                }
            }, tMs);
            timer.unref?.();
            this._pendingPings.set(traceId, {
                startedAt: Date.now(),
                resolve,
                reject,
                timer,
            });
            this.socketHandle.write(frame);
        });
    }
    _failAllPending(code, message) {
        for (const [id, pending] of this._pendingRpcs.entries()) {
            this._pendingRpcs.delete(id);
            if (pending.timer)
                clearTimeout(pending.timer);
            pending.reject(makeCodedError(message, code));
        }
        for (const [id, pending] of this._pendingPings.entries()) {
            this._pendingPings.delete(id);
            if (pending.timer)
                clearTimeout(pending.timer);
            pending.reject(makeCodedError(message, code));
        }
    }
    close() {
        if (this._closed)
            return;
        this._closed = true;
        this._connected = false;
        this._failAllPending("ECONNRESET", "Client is closed");
        if (this.socketHandle) {
            this.socketHandle.destroy();
            this.socketHandle = null;
        }
        this.socket.emit("close");
        this.emit("close");
    }
}
export default NeatClient;
//# sourceMappingURL=neat-client.js.map