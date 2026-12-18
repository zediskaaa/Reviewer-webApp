/** Where learners send bug reports and suggestions. */
export const SUPPORT_EMAIL = "zediskaaa@gmail.com";

export type SupportTopic = "bug" | "suggestion";

/**
 * Subject and starter text. Bug reports also get short prompts and the device
 * details, which the sender can see and edit before sending.
 */
function supportDraft(topic: SupportTopic, userAgent: string) {
  return topic === "bug"
    ? {
        subject: encodeURIComponent("Folionz bug report"),
        body: encodeURIComponent(
          `What happened:\r\n\r\n\r\nWhat I was doing:\r\n\r\n\r\nDevice: ${userAgent}`
        ),
      }
    : {
        subject: encodeURIComponent("Folionz suggestion"),
        body: encodeURIComponent("My suggestion:\r\n\r\n"),
      };
}

/** Opens the device's default mail app. */
export function buildSupportMailto(topic: SupportTopic, userAgent = ""): string {
  const { subject, body } = supportDraft(topic, userAgent);
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
}

/** Opens a new message in Gmail on the web, for devices without a mail app. */
export function buildSupportGmailUrl(topic: SupportTopic, userAgent = ""): string {
  const { subject, body } = supportDraft(topic, userAgent);
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${subject}&body=${body}`;
}
