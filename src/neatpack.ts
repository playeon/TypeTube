export const TAG_NULL = 0x00;
export const TAG_FALSE = 0x01;
export const TAG_TRUE = 0x02;
export const TAG_INT32 = 0x10;
export const TAG_INT64 = 0x11;
export const TAG_FLOAT64 = 0x12;
export const TAG_STRING = 0x20;
export const TAG_BINARY = 0x30;
export const TAG_ARRAY = 0x40;
export const TAG_OBJECT = 0x50;

export const NEATPACK_ORIGIN = 0xDA;
export const ORIGIN_GENERIC = 0x7E3A9F1B;
export const ORIGIN_BROWSER = 0x8B2C4D9A;
export const ORIGIN_NATIVE = 0x9D5E1F3C;

export function isAllowedOrigin(origin: number): boolean {
  return origin === ORIGIN_GENERIC || origin === ORIGIN_BROWSER || origin === ORIGIN_NATIVE;
}

export const NeatIntent = {
  RPC: 0x01,
  EVENT: 0x02,
  PING: 0x03,
  PONG: 0x04,
  AUTH: 0x05,
  NEGOTIATE: 0x06,
  GOAWAY: 0x07,
  ATOMIC_RPC: 0x08,
  UNAUTH: 0x09,
  ERROR: 0x7F,
} as const;

export type NeatIntentType = (typeof NeatIntent)[keyof typeof NeatIntent];

class BufferWriter {
  private buffer: Buffer;
  private offset = 0;

  constructor(initialCapacity = 512) {
    this.buffer = Buffer.allocUnsafe(initialCapacity);
  }

  private ensure(size: number): void {
    if (this.offset + size > this.buffer.length) {
      const newCap = Math.max(this.buffer.length * 2, this.offset + size);
      const newBuf = Buffer.allocUnsafe(newCap);
      this.buffer.copy(newBuf, 0, 0, this.offset);
      this.buffer = newBuf;
    }
  }

  writeUint8(val: number): void {
    this.ensure(1);
    this.buffer[this.offset++] = val & 0xFF;
  }

  writeInt32(val: number): void {
    this.ensure(4);
    this.buffer.writeInt32BE(val, this.offset);
    this.offset += 4;
  }

  writeBigInt64(val: bigint): void {
    this.ensure(8);
    this.buffer.writeBigInt64BE(val, this.offset);
    this.offset += 8;
  }

  writeFloat64(val: number): void {
    this.ensure(8);
    this.buffer.writeDoubleBE(val, this.offset);
    this.offset += 8;
  }

  writeString(val: string): void {
    const byteLen = Buffer.byteLength(val, "utf8");
    this.ensure(4 + byteLen);
    this.buffer.writeInt32BE(byteLen, this.offset);
    this.offset += 4;
    this.buffer.write(val, this.offset, byteLen, "utf8");
    this.offset += byteLen;
  }

  writeBytes(bytes: Uint8Array | Buffer): void {
    this.ensure(bytes.length);
    if (Buffer.isBuffer(bytes)) {
      bytes.copy(this.buffer, this.offset);
    } else {
      this.buffer.set(bytes, this.offset);
    }
    this.offset += bytes.length;
  }

  finish(): Buffer {
    return this.buffer.subarray(0, this.offset);
  }
}

class BufferReader {
  private buffer: Buffer;
  private offset = 0;

  constructor(buf: Buffer | Uint8Array) {
    this.buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  readUint8(): number {
    if (this.offset + 1 > this.buffer.length) throw new RangeError("NeatPack truncated uint8");
    return this.buffer[this.offset++];
  }

  readInt32(): number {
    if (this.offset + 4 > this.buffer.length) throw new RangeError("NeatPack truncated int32");
    const val = this.buffer.readInt32BE(this.offset);
    this.offset += 4;
    return val;
  }

  readBigInt64(): bigint {
    if (this.offset + 8 > this.buffer.length) throw new RangeError("NeatPack truncated int64");
    const val = this.buffer.readBigInt64BE(this.offset);
    this.offset += 8;
    return val;
  }

  readFloat64(): number {
    if (this.offset + 8 > this.buffer.length) throw new RangeError("NeatPack truncated float64");
    const val = this.buffer.readDoubleBE(this.offset);
    this.offset += 8;
    return val;
  }

  readBytes(len: number): Buffer {
    if (len < 0 || this.offset + len > this.buffer.length) throw new RangeError("NeatPack invalid byte length");
    const slice = this.buffer.subarray(this.offset, this.offset + len);
    this.offset += len;
    return slice;
  }

  readString(len: number): string {
    if (len < 0 || this.offset + len > this.buffer.length) throw new RangeError("NeatPack invalid string length");
    const str = this.buffer.toString("utf8", this.offset, this.offset + len);
    this.offset += len;
    return str;
  }
}

function packValue(writer: BufferWriter, val: any): void {
  if (val === null || val === undefined) {
    writer.writeUint8(TAG_NULL);
  } else if (typeof val === "boolean") {
    writer.writeUint8(val ? TAG_TRUE : TAG_FALSE);
  } else if (typeof val === "number") {
    if (Number.isInteger(val) && val >= -2147483648 && val <= 2147483647) {
      writer.writeUint8(TAG_INT32);
      writer.writeInt32(val);
    } else {
      writer.writeUint8(TAG_FLOAT64);
      writer.writeFloat64(val);
    }
  } else if (typeof val === "bigint") {
    writer.writeUint8(TAG_INT64);
    writer.writeBigInt64(val);
  } else if (typeof val === "string") {
    writer.writeUint8(TAG_STRING);
    writer.writeString(val);
  } else if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    writer.writeUint8(TAG_BINARY);
    writer.writeInt32(val.length);
    writer.writeBytes(val);
  } else if (Array.isArray(val)) {
    writer.writeUint8(TAG_ARRAY);
    writer.writeInt32(val.length);
    for (let i = 0; i < val.length; ++i) {
      packValue(writer, val[i]);
    }
  } else if (typeof val === "object") {
    const keys = Object.keys(val);
    writer.writeUint8(TAG_OBJECT);
    writer.writeInt32(keys.length);
    for (let i = 0; i < keys.length; ++i) {
      const k = keys[i];
      const kBytes = Buffer.from(k, "utf8");
      writer.writeInt32(kBytes.length);
      writer.writeBytes(kBytes);
      packValue(writer, val[k]);
    }
  } else {
    writer.writeUint8(TAG_NULL);
  }
}

function unpackValue(reader: BufferReader, depth = 0): any {
  if (depth > 64) throw new RangeError("NeatPack max nesting depth exceeded");
  const tag = reader.readUint8();
  switch (tag) {
    case TAG_NULL:
      return null;
    case TAG_FALSE:
      return false;
    case TAG_TRUE:
      return true;
    case TAG_INT32:
      return reader.readInt32();
    case TAG_INT64: {
      const val = reader.readBigInt64();
      if (val >= -9007199254740991n && val <= 9007199254740991n) {
        return Number(val);
      }
      return val;
    }
    case TAG_FLOAT64:
      return reader.readFloat64();
    case TAG_STRING: {
      const len = reader.readInt32();
      return reader.readString(len);
    }
    case TAG_BINARY: {
      const len = reader.readInt32();
      return reader.readBytes(len);
    }
    case TAG_ARRAY: {
      const count = reader.readInt32();
      if (count < 0) throw new RangeError("NeatPack invalid array count");
      const arr = new Array(count);
      for (let i = 0; i < count; ++i) {
        arr[i] = unpackValue(reader, depth + 1);
      }
      return arr;
    }
    case TAG_OBJECT: {
      const count = reader.readInt32();
      if (count < 0) throw new RangeError("NeatPack invalid object count");
      const obj: Record<string, any> = {};
      for (let i = 0; i < count; ++i) {
        const keyLen = reader.readInt32();
        const key = reader.readString(keyLen);
        obj[key] = unpackValue(reader, depth + 1);
      }
      return obj;
    }
    default:
      return null;
  }
}

export function isNeatPack(uint8Array: Buffer | Uint8Array | null | undefined): boolean {
  return Boolean(uint8Array && uint8Array.length >= 2 && uint8Array[0] === NEATPACK_ORIGIN);
}

export function pack(value: any): Buffer {
  const writer = new BufferWriter();
  writer.writeUint8(NEATPACK_ORIGIN);
  packValue(writer, value);
  return writer.finish();
}

export function unpack(uint8Array: Buffer | Uint8Array): any {
  if (!uint8Array || uint8Array.length < 2) return null;
  if (uint8Array[0] !== NEATPACK_ORIGIN) return null;
  const reader = new BufferReader(uint8Array);
  reader.readUint8();
  return unpackValue(reader);
}

export function writeTraceId(buf: Buffer, offset: number, traceId: number | bigint): void {
  if (typeof traceId === "bigint") {
    buf.writeBigUInt64BE(traceId, offset);
  } else if (typeof traceId === "number" && traceId <= 0xFFFFFFFF) {
    buf.writeUInt32BE(0, offset);
    buf.writeUInt32BE(traceId >>> 0, offset + 4);
  } else {
    const tNum = Number(traceId || 0);
    buf.writeUInt32BE(Math.floor(tNum / 0x100000000), offset);
    buf.writeUInt32BE(tNum >>> 0, offset + 4);
  }
}

export function readTraceId(buf: Buffer, offset: number): bigint {
  return buf.readBigUInt64BE(offset);
}

export const FRAME_HEADER_SIZE = 17;

export function encodeNeatFrame(
  origin: number = ORIGIN_GENERIC,
  intent: number,
  traceId: number | bigint,
  payload?: Buffer | Uint8Array | null
): Buffer {
  const pBuf = payload ? (Buffer.isBuffer(payload) ? payload : Buffer.from(payload)) : Buffer.alloc(0);
  const out = Buffer.allocUnsafe(FRAME_HEADER_SIZE + pBuf.length);
  out.writeUInt32BE(origin >>> 0, 0);
  out[4] = intent & 0xFF;
  out.writeUInt32BE(pBuf.length, 5);
  writeTraceId(out, 9, traceId);
  if (pBuf.length > 0) {
    pBuf.copy(out, FRAME_HEADER_SIZE);
  }
  return out;
}

export function encodeRpcFrame(
  origin: number = ORIGIN_GENERIC,
  traceId: number | bigint,
  method: string,
  data: any
): Buffer {
  const methodBytes = Buffer.from(method, "utf8");
  if (methodBytes.length > 255) throw new RangeError("RPC method name exceeds 255 bytes");
  const pBuf = pack(data !== undefined ? data : null);
  const payload = Buffer.allocUnsafe(1 + methodBytes.length + pBuf.length);
  payload[0] = methodBytes.length;
  methodBytes.copy(payload, 1);
  pBuf.copy(payload, 1 + methodBytes.length);
  return encodeNeatFrame(origin, NeatIntent.RPC, traceId, payload);
}

export function encodeAuthFrame(
  origin: number = ORIGIN_GENERIC,
  traceId: number | bigint,
  data: any
): Buffer {
  const pBuf = pack(data !== undefined ? data : {});
  return encodeNeatFrame(origin, NeatIntent.AUTH, traceId, pBuf);
}

export function encodePingFrame(
  origin: number = ORIGIN_GENERIC,
  traceId: number | bigint
): Buffer {
  return encodeNeatFrame(origin, NeatIntent.PING, traceId, Buffer.from("PING"));
}

export function encodePongFrame(
  origin: number = ORIGIN_GENERIC,
  traceId: number | bigint
): Buffer {
  return encodeNeatFrame(origin, NeatIntent.PONG, traceId, null);
}

export function encodeEventFrame(
  origin: number = ORIGIN_GENERIC,
  traceId: number | bigint,
  eventName: string,
  data: any
): Buffer {
  const nameBytes = Buffer.from(eventName, "utf8");
  if (nameBytes.length > 255) throw new RangeError("Event name exceeds 255 bytes");
  const pBuf = pack(data !== undefined ? data : null);
  const payload = Buffer.allocUnsafe(1 + nameBytes.length + pBuf.length);
  payload[0] = nameBytes.length;
  nameBytes.copy(payload, 1);
  pBuf.copy(payload, 1 + nameBytes.length);
  return encodeNeatFrame(origin, NeatIntent.EVENT, traceId, payload);
}

export function encodeErrorFrame(
  origin: number = ORIGIN_GENERIC,
  traceId: number | bigint,
  code: string,
  message: string,
  extra?: Record<string, any>
): Buffer {
  const pBuf = pack({
    error: String(code || "ERROR"),
    code: String(code || "ERROR"),
    message: String(message || "RPC Error"),
    ...(extra && typeof extra === "object" ? extra : {}),
  });
  return encodeNeatFrame(origin, NeatIntent.ERROR, traceId, pBuf);
}
