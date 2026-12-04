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

function buildFolionEmailShell(params: {
  title: string;
  heading: string;
  bodyText: string;
  ctaLabel: string;
  actionUrl: string;
  footerNote: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeHeading = escapeHtml(params.heading);
  const safeBody = escapeHtml(params.bodyText);
  const safeCta = escapeHtml(params.ctaLabel);
  const safeUrl = escapeHtml(params.actionUrl);
  const safeFooter = escapeHtml(params.footerNote);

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
              <td style="padding-bottom:24px;">
                <a
                  href="${safeUrl}"
                  style="display:inline-block;background-color:#141414;color:#FFFFFF;font-size:14px;font-weight:600;text-decoration:none;padding:12px 26px;border-radius:9999px;"
                >
                  ${safeCta}
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.6;color:#737373;padding-bottom:20px;word-break:break-all;">
                If the button does not open automatically, copy and paste this link into your browser:<br />
                <a href="${safeUrl}" style="color:#5B3FD6;text-decoration:underline;">${safeUrl}</a>
              </td>
            </tr>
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

export function buildVerifyEmailTemplate(
  confirmUrl: string
): RenderedEmailTemplate {
  return {
    subject: "Verify your email address — folionz",
    htmlContent: buildFolionEmailShell({
      title: "Verify your email — folionz",
      heading: "Verify your email address",
      bodyText:
        "Confirm your email address to activate your private folionz study workspace. For your security, this verification link expires automatically.",
      ctaLabel: "Verify email address",
      actionUrl: confirmUrl,
      footerNote:
        "If you did not create a folionz account, you can safely ignore this email—no account will be activated.",
    }),
    textContent: [
      "folionz — Verify your email address",
      "",
      "Confirm your email address to activate your private folionz study workspace:",
      confirmUrl,
      "",
      "If you did not create a folionz account, you can safely ignore this email.",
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
        "We received a request to reset the password for your folionz account. Select the button below to choose a new password.",
      ctaLabel: "Reset password",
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
