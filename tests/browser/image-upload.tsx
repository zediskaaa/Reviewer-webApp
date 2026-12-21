import * as React from "react";
import { createRoot } from "react-dom/client";
import { ImagePickerDialog, type ImageSelection } from "@/components/editor/image-picker-dialog";

const providers = new WeakSet<Blob>();
const unavailable = new WeakSet<Blob>();
const revoked = new WeakSet<Blob>();
const harness = {
  denySelection: false,
  fallbackReads: 0,
  clearedFiles: 0,
  failUploads: 0,
  requests: [] as Array<{ width: number; height: number; sizeBytes: number; mimeType: string }>,
  selected: [] as ImageSelection[],
  open: () => {},
};
(window as typeof window & { imageUploadHarness: typeof harness }).imageUploadHarness = harness;

document.addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
  for (const file of Array.from(input.files ?? [])) {
    providers.add(file);
    if (harness.denySelection) unavailable.add(file);
  }
}, true);
const inputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
Object.defineProperty(HTMLInputElement.prototype, "value", {
  get: inputValue.get,
  set(value: string) {
    if (this.type === "file" && value === "") for (const file of Array.from(this.files ?? []) as File[]) {
      revoked.add(file); harness.clearedFiles++;
    }
    inputValue.set!.call(this, value);
  },
});
const arrayBuffer = Blob.prototype.arrayBuffer;
Object.defineProperty(File.prototype, "arrayBuffer", { value: function (this: File) {
  if (providers.has(this)) return Promise.reject(new DOMException("Provider requires FileReader", "NotReadableError"));
  return arrayBuffer.call(this);
} });
const nativeReader = FileReader.prototype.readAsArrayBuffer;
FileReader.prototype.readAsArrayBuffer = function (file: Blob) {
  if (unavailable.has(file) || revoked.has(file)) throw new DOMException("Provider access expired", "NotReadableError");
  if (providers.has(file)) harness.fallbackReads++;
  return nativeReader.call(this, file);
};
const fetchOriginal = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (String(input) !== "/api/assets/upload-url") return fetchOriginal(input, init);
  if (harness.failUploads > 0) {
    harness.failUploads--;
    return Response.json({ error: "Upload interrupted. Please retry." }, { status: 503 });
  }
  const body = JSON.parse(String(init?.body));
  harness.requests.push(body);
  return Response.json({ deduplicated: true, asset: {
    id: crypto.randomUUID(), mimeType: body.mimeType, sizeBytes: body.sizeBytes, width: body.width, height: body.height,
  } });
};

function Harness() {
  const [open, setOpen] = React.useState(true);
  React.useEffect(() => {
    harness.open = () => { harness.selected = []; setOpen(true); };
  }, []);
  return <ImagePickerDialog open={open} onOpenChange={setOpen} title="Add image to Front (Prompt)"
    userId="11111111-2222-4333-8444-555555555555" maxSelectable={100}
    onSelectImage={(image) => { harness.selected.push(image); }}
    onSelectImages={(images) => { harness.selected.push(...images); }} />;
}
createRoot(document.getElementById("root")!).render(<Harness />);
