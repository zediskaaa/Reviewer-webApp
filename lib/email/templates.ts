export interface RenderedEmailTemplate {
  subject: string;
  htmlContent: string;
  textContent: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Links are plain text on purpose. Brevo rewrites every <a href> to its own
 * tracking domain, which some networks cannot open. Mail apps turn a plain
 * address into a direct link by themselves.
 */
function buildFolionEmailShell(params: {
  title: string;
  heading: string;
  bodyText: string;
  actionUrl: string;
  /** One-time code, for people who cannot open the link. */
  code?: { value: string; hint: string };
  footerNote: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeHeading = escapeHtml(params.heading);
  const safeBody = escapeHtml(params.bodyText);
  const safeUrl = escapeHtml(params.actionUrl);
  const safeFooter = escapeHtml(params.footerNote);
  const codeRow = params.code
    ? `<tr>
              <td style="padding-bottom:24px;">
                <div style="background-color:#F3F0FE;border-radius:14px;padding:18px 20px;">
                  <div style="font-size:13px;line-height:1.5;color:#595959;padding-bottom:8px;">${escapeHtml(params.code.hint)}</div>
                  <div style="font-size:30px;font-weight:700;letter-spacing:0.18em;color:#141414;">${escapeHtml(params.code.value)}</div>
                </div>
              </td>
            </tr>`
    : "";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F2F2F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141414;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F2F2F2;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E5E5E5;border-radius:20px;padding:36px 32px;">
            <tr>
              <td style="padding-bottom:20px;">
                <span style="display:inline-block;background-color:#141414;color:#FFFFFF;font-size:16px;font-weight:700;letter-spacing:-0.03em;padding:6px 14px;border-radius:9999px;">
                  folion<span style="color:#7357F6;">z</span>
                </span>
              </td>
            </tr>
            <tr>
              <td style="font-size:24px;font-weight:600;line-height:1.3;color:#141414;padding-bottom:12px;">
                ${safeHeading}
              </td>
            </tr>
            <tr>
              <td style="font-size:15px;line-height:1.6;color:#595959;padding-bottom:24px;">
                ${safeBody}
              </td>
            </tr>
            <tr>
              <td style="font-size:14px;line-height:1.6;color:#595959;padding-bottom:24px;">
                Open this link:<br />
                <span style="color:#5B3FD6;word-break:break-all;">${safeUrl}</span>
              </td>
            </tr>
            ${codeRow}
            <tr>
              <td style="font-size:13px;line-height:1.6;color:#737373;border-top:1px solid #E5E5E5;padding-top:20px;">
                ${safeFooter}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function codeHint(confirmUrl: string): string {
  return `Or enter this code at ${new URL("/verify-email", confirmUrl)}`;
}

export function buildVerifyEmailTemplate(
  confirmUrl: string,
  code: string
): RenderedEmailTemplate {
  return {
    subject: "Verify your email address — folionz",
    htmlContent: buildFolionEmailShell({
      title: "Verify your email — folionz",
      heading: "Verify your email address",
      bodyText:
        "Confirm your email address to activate your private folionz study workspace. The link and the code below expire automatically.",
      actionUrl: confirmUrl,
      code: { value: code, hint: codeHint(confirmUrl) },
      footerNote:
        "If you did not create a folionz account, you can safely ignore this email. No account will be activated.",
    }),
    textContent: [
      "folionz — Verify your email address",
      "",
      "Open this link to activate your private folionz study workspace:",
      confirmUrl,
      "",
      codeHint(confirmUrl),
      code,
      "",
      "If you did not create a folionz account, you can safely ignore this email.",
    ].join("\n"),
  };
}

/** Sent when an administrator creates the account. */
export function buildActivateAccountTemplate(
  confirmUrl: string,
  code: string
): RenderedEmailTemplate {
  return {
    subject: "Activate your folionz account",
    htmlContent: buildFolionEmailShell({
      title: "Activate your account — folionz",
      heading: "Activate your account",
      bodyText:
        "An administrator created a folionz account for this email address. Activate it and choose your password to start studying. The link and the code below expire automatically.",
      actionUrl: confirmUrl,
      code: { value: code, hint: codeHint(confirmUrl) },
      footerNote:
        "If you were not expecting this, you can safely ignore this email. The account stays inactive.",
    }),
    textContent: [
      "folionz — Activate your account",
      "",
      "An administrator created a folionz account for this email address.",
      "Open this link to activate it and choose your password:",
      confirmUrl,
      "",
      codeHint(confirmUrl),
      code,
      "",
      "If you were not expecting this, you can safely ignore this email.",
    ].join("\n"),
  };
}

export function buildResetPasswordTemplate(
  resetUrl: string
): RenderedEmailTemplate {
  return {
    subject: "Reset your password — folionz",
    htmlContent: buildFolionEmailShell({
      title: "Reset your password — folionz",
      heading: "Reset your password",
      bodyText:
        "We received a request to reset the password for your folionz account. Open the link below to choose a new password.",
      actionUrl: resetUrl,
      footerNote:
        "If you did not request a password reset, you can safely ignore this message. Your current password will remain unchanged.",
    }),
    textContent: [
      "folionz — Reset your password",
      "",
      "We received a request to reset the password for your folionz account.",
      "Open the link below to choose a new password:",
      resetUrl,
      "",
      "If you did not request a password reset, you can safely ignore this message.",
    ].join("\n"),
  };
}
