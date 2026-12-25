/**
 * The one rule for a sync server address, shared by the saved config and the
 * Settings forms.
 *
 * The token is a full read/write credential, so plain `http` is refused unless
 * it names the local machine. A malformed or non-http(s) address is refused too
 * rather than reaching the transport. The empty string stays valid here because
 * clearing the address is still a valid config patch; `endpointOfBase` names the
 * missing address when a request is actually attempted.
 */
export const HTTPS_REQUIRED_MESSAGE =
  "Alamat server harus memakai https. http hanya diizinkan untuk server lokal.";
export const INVALID_BASE_URL_MESSAGE = "Alamat server bukan URL yang valid.";

export type BaseUrlCheck = { ok: true } | { ok: false; message: string };

function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "::1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost")
  );
}

export function validateBaseUrl(value: string): BaseUrlCheck {
  const trimmed = value.trim();
  if (trimmed === "") return { ok: true };
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, message: INVALID_BASE_URL_MESSAGE };
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.hostname === "") {
    return { ok: false, message: INVALID_BASE_URL_MESSAGE };
  }
  if (url.protocol === "http:" && !isLocalHost(url.hostname)) {
    return { ok: false, message: HTTPS_REQUIRED_MESSAGE };
  }
  return { ok: true };
}
