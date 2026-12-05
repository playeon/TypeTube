import { EventEmitter } from "node:events";
export interface NeatClientOptions {
    host?: string;
    port?: number;
    url?: string;
    protocol?: string;
    transport?: string;
    origin?: number;
    timeoutMs?: number;
    connectTimeoutMs?: number;
    net?: {
        host?: string;
        port?: number;
        protocol?: string;
        protocols?: string | string[];
        transport?: string;
    };
}
export interface NeatInvokeOptions {
    timeoutMs?: number;
}
export declare class NeatClient extends EventEmitter {
    private readonly host;
    private readonly port;
    private readonly origin;
    private readonly timeoutMs;
    private readonly connectTimeoutMs;
    private socketHandle;
    private _connected;
    private _closed;
    private _readyPromise;
    private _nextTraceId;
    private _rxBuffer;
    private _pendingRpcs;
    private _pendingPings;
    readonly socket: EventEmitter;
    constructor(config?: string | NeatClientOptions, options?: NeatClientOptions);
    get isConnected(): boolean;
    get closed(): boolean;
    ready(): Promise<void>;
    private _connect;
    private _onData;
    private _dispatchPacket;
    invoke<T = any>(method: string, data?: any, opts?: NeatInvokeOptions): Promise<T>;
    atomicInvoke<T = any>(steps: any[], opts?: NeatInvokeOptions): Promise<T>;
    ping(timeoutMs?: number): Promise<number>;
    private _failAllPending;
    close(): void;
}
export default NeatClient;
//# sourceMappingURL=neat-client.d.ts.map