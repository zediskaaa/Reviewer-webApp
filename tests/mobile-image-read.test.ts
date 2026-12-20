import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageFileReadError, materializeImageFile, readImageFileBytes } from "@/lib/images/read-file";
import { MAX_RAW_UPLOAD_BYTES } from "@/lib/images/config";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const selected = () => new File([png], "25433.png", { type: "image/png", lastModified: 100 });
afterEach(() => vi.unstubAllGlobals());

describe("Mobile image file reads", () => {
  it("copies picker files before access expires and preserves their metadata", async () => {
    const file = selected();
    const nativeRead = file.arrayBuffer.bind(file);
    let accessible = true;
    file.arrayBuffer = vi.fn(() => accessible ? nativeRead() : Promise.reject(new DOMException("Provider permission expired", "NotReadableError")));
    file.slice = vi.fn(() => { throw new DOMException("Provider does not support sliced reads", "NotReadableError"); });
    const owned = await materializeImageFile(file);
    accessible = false;
    await expect(file.arrayBuffer()).rejects.toMatchObject({ name: "NotReadableError" });
    expect(new Uint8Array(await owned.arrayBuffer())).toEqual(png);
    expect(owned.name).toBe(file.name);
    expect(owned.type).toBe("image/png");
    expect(owned.lastModified).toBe(100);
    expect(file.slice).not.toHaveBeenCalled();
  });
  it("falls back to FileReader when a mobile provider rejects arrayBuffer", async () => {
    const file = selected();
    file.arrayBuffer = vi.fn().mockRejectedValue(new DOMException("Native read unavailable", "NotReadableError"));
    const read = vi.fn();
    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer = png.slice().buffer;
      onload?: () => void;
      readAsArrayBuffer(blob: Blob) { read(blob); queueMicrotask(() => this.onload?.()); }
    });
    const owned = await materializeImageFile(file);
    expect(read).toHaveBeenCalledWith(file);
    expect(new Uint8Array(await owned.arrayBuffer())).toEqual(png);
  });
  it("asks for re-selection when both provider readers fail", async () => {
    const file = selected();
    file.arrayBuffer = vi.fn().mockRejectedValue(new DOMException("Not readable", "NotReadableError"));
    vi.stubGlobal("FileReader", class {
      onerror?: () => void;
      readAsArrayBuffer() { queueMicrotask(() => this.onerror?.()); }
    });
    await expect(materializeImageFile(file)).rejects.toBeInstanceOf(ImageFileReadError);
    await expect(materializeImageFile(file)).rejects.toThrow(/Select it again/);
  });
  it("rejects incomplete provider reads instead of uploading a damaged image", async () => {
    const file = selected();
    file.arrayBuffer = vi.fn().mockResolvedValue(png.slice(0, 5).buffer);
    await expect(materializeImageFile(file)).rejects.toBeInstanceOf(ImageFileReadError);
  });
  it("can cancel an in-progress FileReader without leaving an active reader", async () => {
    const file = selected();
    file.arrayBuffer = vi.fn().mockRejectedValue(new DOMException("Not readable", "NotReadableError"));
    const abort = vi.fn();
    vi.stubGlobal("FileReader", class {
      onabort?: () => void;
      readAsArrayBuffer() {}
      abort() { abort(); this.onabort?.(); }
    });
    const controller = new AbortController();
    const pending = readImageFileBytes(file, controller.signal);
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(abort).toHaveBeenCalledOnce();
  });
  it("keeps size and file-signature validation when preparing uploads", async () => {
    const disguised = new File(["<svg>not a PNG</svg>"], "diagram.png", { type: "image/png" });
    await expect(materializeImageFile(disguised)).rejects.toThrow(/Unsupported file format/);
    const oversized = selected();
    Object.defineProperty(oversized, "size", { value: MAX_RAW_UPLOAD_BYTES + 1 });
    oversized.arrayBuffer = vi.fn();
    await expect(materializeImageFile(oversized)).rejects.toThrow(/under 10 MB/);
    expect(oversized.arrayBuffer).not.toHaveBeenCalled();
  });
});
