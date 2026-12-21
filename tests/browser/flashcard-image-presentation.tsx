import * as React from "react";
import { createRoot } from "react-dom/client";
import { RichTextViewer } from "@/components/editor/rich-text-viewer";
import type { RichTextDoc } from "@/types/database";

const browserWindow = window as typeof window & { flipCount: number };
browserWindow.flipCount = 0;
const answerDoc: RichTextDoc = { type: "doc", content: [
  { type: "paragraph", attrs: { textAlign: "left", indent: 2 }, content: [{ type: "text", text: "SELENA" }] },
  { type: "heading", attrs: { level: 2, textAlign: "right", indent: 1 }, content: [{ type: "text", text: "Centered answer heading" }] },
] };

function imageDoc(index: number): RichTextDoc {
  return { type: "doc", content: [{ type: "paragraph" }, { type: "studyImage", attrs: {
    imageId: `${index}1111111-2222-4333-8444-555555555555`,
    widthPercent: [25, 50, 100][index - 1],
    align: "right", wrap: true, offsetX: .15, offsetY: 80,
    alt: ["Landscape diagram", "Square diagram", "Portrait diagram"][index - 1],
  } }] };
}

createRoot(document.getElementById("root")!).render(
  <main className="mx-auto max-w-3xl p-4">
    {(["preview", "review"] as const).map((mode) => (
      <section key={`answer-${mode}`} data-answer-alignment={mode} className="text-left">
        <RichTextViewer userId="image-test" doc={answerDoc} contentAlignment="center" />
      </section>
    ))}
    <section data-original-alignment="">
      <RichTextViewer userId="image-test" doc={answerDoc} />
    </section>
    {(["preview", "review"] as const).map((mode) => (
      <section key={mode} data-mode={mode} onClick={() => { browserWindow.flipCount++; }}>
        {[1, 2, 3].map((index) => (
          <div key={index} data-card-frame="" className="folio-flashcard-body flex flex-col px-3 py-4">
          <div className="folio-flashcard-stage my-auto w-full shrink-0">
          <RichTextViewer key={index} userId="image-test" doc={imageDoc(index)} imagePresentation="flashcard" />
          </div>
          </div>
        ))}
      </section>
    ))}
    <div data-text-frame="" className="folio-flashcard-body flex flex-col justify-center p-4">
      <p>The network defense function concerned with taking action when an incident occurs.</p>
    </div>
    <div data-long-frame="" className="folio-flashcard-body flex flex-col p-4">
      <div className="folio-flashcard-stage my-auto w-full shrink-0">
        <div className="folio-flip-scene">
          <div className="folio-flip-inner" data-flipped="false">
            <div data-long-face="" className="folio-flip-face folio-flip-face-front flex flex-col justify-center">
              {Array.from({ length: 40 }, (_, index) => <p key={index}>Long prompt line {index}</p>)}
            </div>
            <div data-short-face="" className="folio-flip-face folio-flip-face-back flex flex-col justify-center">
              <p>SELENA</p>
            </div>
          </div>
        </div>
      </div>
    </div>
    <section data-mode="note">
      <RichTextViewer userId="image-test" doc={{ type: "doc", content: [{
        type: "studyImage", attrs: { imageId: "31111111-2222-4333-8444-555555555555", widthPercent: 25, align: "right", wrap: true },
      }] }} />
    </section>
  </main>
);
