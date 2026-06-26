(() => {
  "use strict";

  const api = typeof browser !== "undefined" ? browser : chrome;

  const isSupportedUrl = (href) => {
    try {
      const url = new URL(href);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  };

  const privateOpenError = (error) => {
    const detail = error?.message || "";

    if (/incognito|private/i.test(detail)) {
      return {
        ok: false,
        error: "Private tab blocked. Enable private/incognito access for HN Keyboard Boost.",
        detail,
      };
    }

    if (/windows.*create|private-window APIs|api/i.test(detail)) {
      return {
        ok: false,
        error: "Private tabs are not supported by this browser for extensions.",
        detail,
      };
    }

    return {
      ok: false,
      error: "Private tab blocked by the browser. Check extension permissions and try again.",
      detail,
    };
  };

  const createPrivateWindow = (href) => {
    if (!api.windows?.create) {
      return Promise.reject(new Error("This browser does not expose private-window APIs to extensions"));
    }

    if (typeof browser !== "undefined" && browser.windows?.create) {
      return browser.windows.create({ url: href, incognito: true }).then(() => undefined);
    }

    return new Promise((resolve, reject) => {
      api.windows.create({ url: href, incognito: true }, () => {
        const error = api.runtime.lastError;

        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  };

  const handleOpenPrivateMessage = (message) => {
    if (!isSupportedUrl(message.href)) {
      return Promise.resolve({
        ok: false,
        error: "This link cannot be opened privately because it is not an http/https URL.",
      });
    }

    return createPrivateWindow(message.href)
      .then(() => {
        return { ok: true };
      })
      .catch(privateOpenError);
  };

  const handleMessage = (message, sender, sendResponse) => {
    if (message?.type !== "HNKB_OPEN_PRIVATE") return false;

    if (typeof browser !== "undefined" && browser.runtime?.onMessage) {
      return handleOpenPrivateMessage(message);
    }

    handleOpenPrivateMessage(message).then(sendResponse);

    return true;
  };

  api.runtime.onMessage.addListener(handleMessage);
})();
