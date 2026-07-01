(() => {
  "use strict";

  const INSTANCE_KEY = "__hnKeyboardBoostInstance__";

  if (window[INSTANCE_KEY]?.cleanup) {
    window[INSTANCE_KEY].cleanup();
  }

  const SELECTED_CLASS = "hnkb-selected";
  const LINK_SELECTED_CLASS = "hnkb-link-selected";
  const NUDGE_CLASS = "hnkb-nudge";

  const STYLE_ID = "hnkb-style";
  const HELP_ID = "hnkb-help";
  const STATUS_ID = "hnkb-status";
  const NUDGE_ID = "hnkb-nudge-popup";
  const JUMP_ID = "hnkb-jump-popup";

  const INDENT_WIDTH = 40;
  const HN_HOME_URL = "https://news.ycombinator.com/";
  const JUMP_DELAY_MS = 1100;

  const state = {
    selectedId: null,
    selectedLinkItemId: null,
    selectedLinkIndex: -1,
    enabled: true,
    jumpBuffer: "",
    jumpTimer: null,
    jumpToken: 0,
    controller: new AbortController(),
    timers: new Set(),
  };

  const { signal } = state.controller;

  const setManagedTimeout = (fn, delay) => {
    const timerId = window.setTimeout(() => {
      state.timers.delete(timerId);

      if (state.jumpTimer === timerId) {
        state.jumpTimer = null;
      }

      fn();
    }, delay);

    state.timers.add(timerId);
    return timerId;
  };

  const clearManagedTimeout = (timerId) => {
    if (!timerId) return;

    window.clearTimeout(timerId);
    state.timers.delete(timerId);

    if (state.jumpTimer === timerId) {
      state.jumpTimer = null;
    }
  };

  const clearManagedTimers = () => {
    for (const timerId of state.timers) {
      window.clearTimeout(timerId);
    }

    state.timers.clear();
    state.jumpTimer = null;
  };

  const isTyping = () => {
    const el = document.activeElement;

    return !!(
      el &&
      (
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        el.isContentEditable
      )
    );
  };

  const isVisible = (el) => {
    return !!(
      el &&
      (
        el.offsetWidth ||
        el.offsetHeight ||
        el.getClientRects().length
      )
    );
  };

  const removeElementById = (id) => {
    document.getElementById(id)?.remove();
  };

  const isCommentPage = () => {
    return document.querySelectorAll("tr.comtr").length > 0;
  };

  const getCommentDepth = (row) => {
    const indentImg = row.querySelector(".ind img");
    if (!indentImg) return 0;

    const width = Number(indentImg.getAttribute("width") || 0);
    return Math.floor(width / INDENT_WIDTH);
  };

  const hasNativeCollapseControl = (row) => {
    return !!row.querySelector(".togg");
  };

  const isNativeCollapsedRoot = (row) => {
    const togg = row.querySelector(".togg");
    if (!togg) return false;

    const text = togg.textContent.trim();
    return text === "[+]" || text === "+";
  };

  const isCommentVisible = (row) => {
    // Important:
    // A collapsed HN comment root should remain navigable.
    // HN hides descendants, but the root row still contains the native [+] toggle.
    if (!isVisible(row)) return false;

    // Do not require .commtext to be visible. On native collapsed rows,
    // HN may hide or shrink the text area, but the root row is still the
    // navigable object.
    if (isNativeCollapsedRoot(row)) return true;

    // Normal visible comment row.
    return true;
  };

  const getAllCommentItems = () => {
    return [...document.querySelectorAll("tr.comtr")].map((row, domIndex) => ({
      row,
      domIndex,
      id: row.id,
      depth: getCommentDepth(row),
      visible: isCommentVisible(row),
      collapsed: isNativeCollapsedRoot(row),
    }));
  };

  const getCommentItems = () => {
    return getAllCommentItems()
      .filter((item) => item.visible)
      .map((item, visibleIndex) => ({
        ...item,
        visibleIndex,
      }));
  };

  const getStoryItems = () => {
    return [...document.querySelectorAll("tr.athing")]
      .filter(isVisible)
      .map((row, visibleIndex) => ({
        row,
        visibleIndex,
        domIndex: visibleIndex,
        id: row.id || `story-${visibleIndex}`,
        depth: 0,
        visible: true,
        collapsed: false,
      }));
  };

  const getItems = () => {
    return isCommentPage() ? getCommentItems() : getStoryItems();
  };

  const getCurrentIndex = () => {
    const items = getItems();

    if (!items.length) return -1;

    if (state.selectedId) {
      const selectedIndex = items.findIndex((item) => item.id === state.selectedId);

      if (selectedIndex !== -1) {
        return selectedIndex;
      }
    }

    return 0;
  };

  const currentItem = () => {
    const items = getItems();
    const index = getCurrentIndex();

    if (index < 0) return null;

    return items[index];
  };

  const currentRow = () => {
    return currentItem()?.row || null;
  };

  const clearSelection = () => {
    document.querySelectorAll(`.${SELECTED_CLASS}`).forEach((el) => {
      el.classList.remove(SELECTED_CLASS);
    });
  };

  const clearCommentLinkSelection = () => {
    document.querySelectorAll(`.${LINK_SELECTED_CLASS}`).forEach((el) => {
      el.classList.remove(LINK_SELECTED_CLASS);
    });
  };

  const resetCommentLinkSelection = () => {
    clearCommentLinkSelection();
    state.selectedLinkItemId = null;
    state.selectedLinkIndex = -1;
  };

  const nudgeCurrentRow = () => {
    const row = currentRow();

    if (!row) return;

    row.classList.remove(NUDGE_CLASS);
    void row.offsetWidth;
    row.classList.add(NUDGE_CLASS);

    setManagedTimeout(() => {
      row.classList.remove(NUDGE_CLASS);
    }, 220);
  };

  const showStatus = (message, duration = 1200, title = "") => {
    removeElementById(STATUS_ID);

    const status = document.createElement("div");
    status.id = STATUS_ID;
    status.textContent = message;

    if (title) {
      status.title = title;
    }

    document.body.appendChild(status);

    setManagedTimeout(() => {
      status.remove();
    }, duration);
  };

  const showNudge = (message = "No target", duration = 700, title = "") => {
    removeElementById(NUDGE_ID);
    nudgeCurrentRow();

    const nudge = document.createElement("div");
    nudge.id = NUDGE_ID;
    nudge.textContent = message;
    nudge.style.setProperty("--hnkb-nudge-duration", `${duration}ms`);

    if (title) {
      nudge.title = title;
    }

    document.body.appendChild(nudge);

    setManagedTimeout(() => {
      nudge.remove();
    }, duration);
  };

  const showJump = () => {
    removeElementById(JUMP_ID);

    if (!state.jumpBuffer) return;

    const jump = document.createElement("div");
    jump.id = JUMP_ID;
    jump.textContent = `Jump to #${state.jumpBuffer}`;
    document.body.appendChild(jump);
  };

  const clearJumpBuffer = () => {
    state.jumpBuffer = "";
    state.jumpToken += 1;

    clearManagedTimeout(state.jumpTimer);
    state.jumpTimer = null;

    removeElementById(JUMP_ID);
  };

  const selectIndex = (newIndex, options = {}) => {
    if (!state.enabled) return false;

    const items = getItems();

    if (!items.length) {
      clearSelection();
      state.selectedId = null;
      showNudge("No items");
      return false;
    }

    const index = Math.max(0, Math.min(newIndex, items.length - 1));
    const item = items[index];

    state.selectedId = item.id;

    clearSelection();

    if (state.selectedLinkItemId !== item.id) {
      resetCommentLinkSelection();
    }

    item.row.classList.add(SELECTED_CLASS);

    if (options.scroll !== false) {
      item.row.scrollIntoView({ block: "center" });
    }

    return true;
  };

  const selectItem = (item, options = {}) => {
    if (!item) {
      showNudge("No target");
      return false;
    }

    const items = getItems();
    const index = items.findIndex((candidate) => candidate.id === item.id);

    if (index === -1) {
      showNudge("No visible target");
      return false;
    }

    return selectIndex(index, options);
  };

  const getRowViewportPosition = (row) => {
    if (!row) return "missing";

    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const rect = row.getBoundingClientRect();

    if (rect.bottom <= 0) return "above";
    if (rect.top >= viewportHeight) return "below";

    return "inside";
  };

  const findViewportCatchUpIndex = (position, filter = () => true) => {
    const items = getItems();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const visibleIndexes = [];

    items.forEach((item, index) => {
      const rect = item.row.getBoundingClientRect();

      if (rect.bottom > 0 && rect.top < viewportHeight && filter(item)) {
        visibleIndexes.push(index);
      }
    });

    if (!visibleIndexes.length) return -1;

    return position === "below" ? visibleIndexes[visibleIndexes.length - 1] : visibleIndexes[0];
  };

  const catchUpToViewport = (options = {}) => {
    const items = getItems();
    const currentIndex = getCurrentIndex();
    const current = items[currentIndex];

    if (!current) return false;

    const position = getRowViewportPosition(current.row);

    if (position === "inside") return false;

    const viewportIndex = findViewportCatchUpIndex(position, options.filter);

    if (viewportIndex === -1 || viewportIndex === currentIndex) {
      showNudge(options.emptyMessage || "No visible item");
      return true;
    }

    const selected = selectIndex(viewportIndex, { scroll: false });

    if (selected) {
      showStatus("Caught up to visible item", 700);
    }

    return true;
  };

  const findTopLevelIndexFrom = (startIndex, direction) => {
    const items = getItems();

    for (let i = startIndex; i >= 0 && i < items.length; i += direction) {
      if (items[i].depth === 0) {
        return i;
      }
    }

    return -1;
  };

  const catchUpToTopLevelViewport = (direction) => {
    const items = getItems();
    const currentIndex = getCurrentIndex();
    const current = items[currentIndex];

    if (!current) return false;

    const position = getRowViewportPosition(current.row);

    if (position === "inside") return false;

    const edgeIndex = findViewportCatchUpIndex(direction < 0 ? "below" : "above");
    const topLevelIndex = edgeIndex === -1 ? -1 : findTopLevelIndexFrom(edgeIndex, direction);

    if (topLevelIndex === -1 || topLevelIndex === currentIndex) {
      showNudge("No visible thread");
      return true;
    }

    const target = items[topLevelIndex];
    const selected = selectIndex(topLevelIndex, {
      scroll: getRowViewportPosition(target.row) === "inside" ? false : undefined,
    });

    if (selected) {
      showStatus("Caught up to visible thread", 700);
    }

    return true;
  };

  const moveBy = (delta, message = "No target") => {
    return moveToIndex(getCurrentIndex() + delta, message);
  };

  const moveToIndex = (newIndex, message = "No target") => {
    const items = getItems();
    const currentIndex = getCurrentIndex();

    if (!items.length) {
      showNudge("No items");
      return false;
    }

    const nextIndex = Math.max(0, Math.min(newIndex, items.length - 1));
    const current = items[currentIndex];
    const next = items[nextIndex];

    if (!next || current?.id === next.id) {
      showNudge(message);
      return false;
    }

    return selectIndex(nextIndex);
  };

  const jumpToNumber = (buffer = state.jumpBuffer) => {
    if (!buffer) return false;

    const targetNumber = Number(buffer);
    const items = getItems();

    clearJumpBuffer();

    if (!Number.isInteger(targetNumber) || targetNumber <= 0) {
      showNudge("Invalid item number");
      return false;
    }

    if (!items.length) {
      showNudge("No items");
      return false;
    }

    if (targetNumber > items.length) {
      showNudge(`No item #${targetNumber}`);
      return false;
    }

    return selectIndex(targetNumber - 1);
  };

  const pushJumpDigit = (digit) => {
    if (digit === "0" && state.jumpBuffer === "") {
      showNudge("Item numbers start at 1");
      return false;
    }

    state.jumpBuffer += digit;
    state.jumpToken += 1;

    const token = state.jumpToken;
    const bufferSnapshot = state.jumpBuffer;

    showJump();

    clearManagedTimeout(state.jumpTimer);

    state.jumpTimer = setManagedTimeout(() => {
      if (token !== state.jumpToken) return;
      jumpToNumber(bufferSnapshot);
    }, JUMP_DELAY_MS);

    return true;
  };

  const findVisibleAncestor = (hiddenId) => {
    const all = getAllCommentItems();
    const hiddenIndex = all.findIndex((item) => item.id === hiddenId);

    if (hiddenIndex === -1) return null;

    const current = all[hiddenIndex];

    for (let i = hiddenIndex - 1; i >= 0; i--) {
      if (all[i].depth < current.depth && all[i].visible) {
        return all[i];
      }
    }

    return null;
  };

  const normalizeSelection = () => {
    if (!state.enabled) return;

    const items = getItems();

    if (!items.length) {
      clearSelection();
      state.selectedId = null;
      return;
    }

    if (state.selectedId) {
      const stillVisible = items.find((item) => item.id === state.selectedId);

      if (stillVisible) {
        clearSelection();
        stillVisible.row.classList.add(SELECTED_CLASS);
        return;
      }

      const ancestor = isCommentPage() ? findVisibleAncestor(state.selectedId) : null;

      if (ancestor) {
        selectItem(ancestor, { scroll: false });
        return;
      }
    }

    selectIndex(0, { scroll: false });
  };

  const getStoryLink = () => {
    return currentRow()?.querySelector(".titleline > a, .storylink");
  };

  const getCommentsLink = () => {
    const row = currentRow();
    if (!row) return null;

    const subtext = row.nextElementSibling;
    if (!subtext) return null;

    return [...subtext.querySelectorAll("a")].find((a) => {
      const text = a.textContent.trim().toLowerCase();
      return text.includes("comment") || text === "discuss";
    });
  };

  const getCommentLinks = (row = currentRow()) => {
    if (!row || !isCommentPage()) return [];

    return [...row.querySelectorAll(".commtext a[href]")]
      .filter((link) => link.href && isVisible(link));
  };

  const highlightCommentLink = (link) => {
    clearCommentLinkSelection();

    if (!link) return;

    link.classList.add(LINK_SELECTED_CLASS);
    link.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const getSelectedCommentLink = (options = {}) => {
    const item = currentItem();
    if (!item || !isCommentPage()) return null;

    const links = getCommentLinks(item.row);
    if (!links.length) return null;

    if (state.selectedLinkItemId !== item.id) {
      if (!options.selectFirst) return null;

      state.selectedLinkItemId = item.id;
      state.selectedLinkIndex = 0;
    }

    const index = Math.max(0, Math.min(state.selectedLinkIndex, links.length - 1));
    state.selectedLinkIndex = index;

    const link = links[index];
    highlightCommentLink(link);

    return link;
  };

  const selectCommentLink = (direction) => {
    const item = currentItem();
    if (!item || !isCommentPage()) return false;

    const links = getCommentLinks(item.row);
    if (!links.length) {
      showNudge("No link in comment");
      return false;
    }

    let index;

    if (state.selectedLinkItemId === item.id && state.selectedLinkIndex >= 0) {
      index = (state.selectedLinkIndex + direction + links.length) % links.length;
    } else {
      index = direction < 0 ? links.length - 1 : 0;
    }

    state.selectedLinkItemId = item.id;
    state.selectedLinkIndex = index;

    highlightCommentLink(links[index]);
    showStatus(`Comment link ${index + 1}/${links.length}`);

    return true;
  };

  const getOpenTargetLink = () => {
    return getSelectedCommentLink({ selectFirst: true }) || getStoryLink() || getCommentsLink();
  };

  const getUpvoteLink = () => {
    return currentRow()?.querySelector("a[id^='up_']");
  };

  const getReplyLink = () => {
    return currentRow()?.querySelector("a[href^='reply?id=']");
  };

  const getMoreLink = () => {
    return [...document.querySelectorAll("a")].find((a) => {
      return a.textContent.trim().toLowerCase() === "more";
    });
  };

  const getNativeCollapseLink = () => {
    const row = currentRow();
    if (!row || !isCommentPage()) return null;

    return row.querySelector(".togg");
  };

  const sendRuntimeMessage = (message) => {
    if (typeof browser !== "undefined" && browser.runtime?.sendMessage) {
      return browser.runtime.sendMessage(message);
    }

    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(message, (response) => {
          const error = chrome.runtime.lastError;

          if (error) {
            reject(error);
            return;
          }

          resolve(response);
        });
      });
    }

    return Promise.reject(new Error("No extension runtime"));
  };

  const openPrivateLink = (href) => {
    sendRuntimeMessage({ type: "HNKB_OPEN_PRIVATE", href })
      .then((response) => {
        if (!response?.ok) {
          nudgeCurrentRow();
          showStatus(
            response?.error || "Private tab did not open. Check extension private-window access.",
            5200,
            response?.detail || ""
          );
        }
      })
      .catch((error) => {
        nudgeCurrentRow();
        showStatus(
          "Private tab blocked. Enable private/incognito access for HN Keyboard Boost.",
          5200,
          error?.message || ""
        );
      });
  };

  const openLink = (link, message = "No link", mode = "same") => {
    if (!link) {
      showNudge(message);
      return false;
    }

    if (mode === "private") {
      openPrivateLink(link.href);
    } else if (mode === "newTab") {
      window.open(link.href, "_blank", "noopener,noreferrer");
    } else {
      location.href = link.href;
    }

    return true;
  };

  const clickLink = (link, message = "No target") => {
    if (!link) {
      showNudge(message);
      return false;
    }

    link.click();
    return true;
  };

  const goHome = () => {
    location.href = HN_HOME_URL;
    return true;
  };

  const toggleCurrentCommentCollapse = () => {
    const link = getNativeCollapseLink();

    if (!link) {
      showNudge("No collapse control");
      return false;
    }

    link.click();

    setManagedTimeout(() => {
      normalizeSelection();
    }, 0);

    return true;
  };

  const findParentIndex = () => {
    const comments = getCommentItems();
    const currentIndex = getCurrentIndex();
    const current = comments[currentIndex];

    if (!current) return currentIndex;

    for (let i = currentIndex - 1; i >= 0; i--) {
      if (comments[i].depth < current.depth) {
        return i;
      }
    }

    return currentIndex;
  };

  const findFirstChildIndex = () => {
    const comments = getCommentItems();
    const currentIndex = getCurrentIndex();
    const current = comments[currentIndex];

    if (!current) return currentIndex;

    for (let i = currentIndex + 1; i < comments.length; i++) {
      if (comments[i].depth <= current.depth) {
        return currentIndex;
      }

      if (comments[i].depth === current.depth + 1) {
        return i;
      }
    }

    return currentIndex;
  };

  const findNextSiblingIndex = () => {
    const comments = getCommentItems();
    const currentIndex = getCurrentIndex();
    const current = comments[currentIndex];

    if (!current) return currentIndex;

    for (let i = currentIndex + 1; i < comments.length; i++) {
      if (comments[i].depth < current.depth) {
        return currentIndex;
      }

      if (comments[i].depth === current.depth) {
        return i;
      }
    }

    return currentIndex;
  };

  const findPreviousSiblingIndex = () => {
    const comments = getCommentItems();
    const currentIndex = getCurrentIndex();
    const current = comments[currentIndex];

    if (!current) return currentIndex;

    for (let i = currentIndex - 1; i >= 0; i--) {
      if (comments[i].depth < current.depth) {
        return currentIndex;
      }

      if (comments[i].depth === current.depth) {
        return i;
      }
    }

    return currentIndex;
  };

  const findNextTopLevelIndex = () => {
    const comments = getCommentItems();
    const currentIndex = getCurrentIndex();

    for (let i = currentIndex + 1; i < comments.length; i++) {
      if (comments[i].depth === 0) {
        return i;
      }
    }

    return currentIndex;
  };

  const findPreviousTopLevelIndex = () => {
    const comments = getCommentItems();
    const currentIndex = getCurrentIndex();

    for (let i = currentIndex - 1; i >= 0; i--) {
      if (comments[i].depth === 0) {
        return i;
      }
    }

    return currentIndex;
  };

  const toggleEnabled = () => {
    state.enabled = !state.enabled;
    clearJumpBuffer();

    if (state.enabled) {
      showStatus("HN Keyboard Boost enabled");
      normalizeSelection();
    } else {
      clearSelection();
      resetCommentLinkSelection();
      removeElementById(HELP_ID);
      removeElementById(NUDGE_ID);
      showStatus("HN Keyboard Boost disabled");
    }
  };

  const toggleHelp = () => {
    clearJumpBuffer();

    const existing = document.getElementById(HELP_ID);

    if (existing) {
      existing.remove();
      return;
    }

    const help = document.createElement("div");
    help.id = HELP_ID;
    help.innerHTML = `
      <strong>HN Keyboard Boost</strong>
      <table>
        <tbody>
          <tr><td><code>j</code> / <code>k</code></td><td>next / previous visible item</td></tr>
          <tr><td>item shortcuts</td><td>catch up after mouse scroll before acting</td></tr>
          <tr><td><code>h</code> / <code>l</code></td><td>parent / first child</td></tr>
          <tr><td><code>J</code> / <code>K</code></td><td>next / previous sibling</td></tr>
          <tr><td><code>[</code> / <code>]</code></td><td>previous / next top-level thread</td></tr>
          <tr><td><code>1</code>...<code>9</code></td><td>jump to item number</td></tr>
          <tr><td><code>Enter</code></td><td>jump immediately</td></tr>
          <tr><td><code>Esc</code></td><td>cancel number jump</td></tr>
          <tr><td><code>x</code></td><td>HN-native collapse / reveal</td></tr>
          <tr><td><code>n</code> / <code>b</code></td><td>next / previous link in comment</td></tr>
          <tr><td><code>o</code> / <code>O</code> / <code>p</code></td><td>open selected comment link (or story link) / new tab / private tab</td></tr>
          <tr><td><code>c</code> / <code>.</code></td><td>comments</td></tr>
          <tr><td><code>r</code></td><td>reply</td></tr>
          <tr><td><code>v</code></td><td>upvote</td></tr>
          <tr><td><code>m</code></td><td>more / next page</td></tr>
          <tr><td><code>u</code></td><td>HN home</td></tr>
          <tr><td><code>g</code> / <code>G</code></td><td>first / last item</td></tr>
          <tr><td><code>?</code></td><td>toggle help</td></tr>
          <tr><td><code>\`</code></td><td>enable / disable</td></tr>
        </tbody>
      </table>
    `;

    document.body.appendChild(help);
  };

  const injectStyle = () => {
    removeElementById(STYLE_ID);

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .${SELECTED_CLASS} {
        outline: 2px solid #ff6600 !important;
        outline-offset: 2px !important;
        background: #fff4e5 !important;
      }

      .${SELECTED_CLASS} .commtext,
      .${SELECTED_CLASS} .titleline {
        background: #fff4e5 !important;
      }

      .${LINK_SELECTED_CLASS} {
        outline: 2px solid #ff6600 !important;
        outline-offset: 1px !important;
        background: #ffe0bd !important;
      }

      .${NUDGE_CLASS} {
        animation: hnkb-nudge-shake 180ms ease-in-out;
      }

      @keyframes hnkb-nudge-shake {
        0% { transform: translateX(0); }
        25% { transform: translateX(-3px); }
        50% { transform: translateX(3px); }
        75% { transform: translateX(-2px); }
        100% { transform: translateX(0); }
      }

      #${HELP_ID},
      #${STATUS_ID},
      #${NUDGE_ID},
      #${JUMP_ID} {
        position: fixed;
        z-index: 2147483647;
        font-family: Verdana, Geneva, sans-serif;
        font-size: 12px;
        color: #000;
        background: #f6f6ef;
        border: 2px solid #ff6600;
        box-shadow: 0 4px 18px rgba(0, 0, 0, 0.2);
      }

      #${HELP_ID} {
        top: 16px;
        right: 16px;
        max-width: 420px;
        padding: 12px 14px;
        line-height: 1.5;
      }

      #${HELP_ID} strong {
        display: block;
        margin-bottom: 8px;
      }

      #${HELP_ID} table {
        border-collapse: collapse;
      }

      #${HELP_ID} td {
        padding: 2px 8px 2px 0;
        vertical-align: top;
      }

      #${HELP_ID} code {
        background: #fff;
        border: 1px solid #ddd;
        padding: 1px 4px;
        white-space: nowrap;
      }

      #${STATUS_ID},
      #${NUDGE_ID},
      #${JUMP_ID} {
        right: 16px;
        bottom: 16px;
        max-width: min(520px, calc(100vw - 32px));
        padding: 8px 10px;
        line-height: 1.4;
      }

      #${JUMP_ID} {
        bottom: 54px;
      }

      #${NUDGE_ID} {
        animation: hnkb-nudge-pop var(--hnkb-nudge-duration, 700ms) ease-in-out;
      }

      @keyframes hnkb-nudge-pop {
        0% { opacity: 0; transform: translateY(4px); }
        15% { opacity: 1; transform: translateY(0); }
        80% { opacity: 1; transform: translateY(0); }
        100% { opacity: 0; transform: translateY(4px); }
      }
    `;

    document.head.appendChild(style);
  };

  const isHelpKey = (event) => {
    return (
      event.key === "?" ||
      (event.key === "/" && event.shiftKey) ||
      (event.code === "Slash" && event.shiftKey)
    );
  };

  const isToggleKey = (event) => {
    return (
      event.key === "`" ||
      event.code === "Backquote"
    );
  };

  const handleGlobalShortcuts = (event) => {
    if (isToggleKey(event)) {
      event.preventDefault();
      toggleEnabled();
      return true;
    }

    if (isHelpKey(event)) {
      event.preventDefault();
      toggleHelp();
      return true;
    }

    return false;
  };

  const handleJumpInput = (event) => {
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      pushJumpDigit(event.key);
      return true;
    }

    if (event.key === "Enter" && state.jumpBuffer) {
      event.preventDefault();
      jumpToNumber(state.jumpBuffer);
      return true;
    }

    if (event.key === "Escape" && state.jumpBuffer) {
      event.preventDefault();
      clearJumpBuffer();
      showStatus("Jump cancelled");
      return true;
    }

    if (state.jumpBuffer) {
      event.preventDefault();
      clearJumpBuffer();
      showStatus("Jump cancelled");
      return true;
    }

    return false;
  };

  const handleStoryOrCommentNavigation = (event) => {
    switch (event.key) {
      case "j":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        moveBy(1, "Already at last item");
        return true;

      case "k":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        moveBy(-1, "Already at first item");
        return true;

      case "g":
        event.preventDefault();
        moveToIndex(0, "Already at first item");
        return true;

      case "G":
        event.preventDefault();
        moveToIndex(getItems().length - 1, "Already at last item");
        return true;

      case "o":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        openLink(getOpenTargetLink(), isCommentPage() ? "No link in comment" : "No story/comment link");
        return true;

      case "O":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        openLink(getOpenTargetLink(), isCommentPage() ? "No link in comment" : "No story/comment link", "newTab");
        return true;

      case "c":
      case ".":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        openLink(getCommentsLink(), "No comments link");
        return true;

      case "v":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        clickLink(getUpvoteLink(), "No upvote link");
        return true;

      case "r":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        openLink(getReplyLink(), "No reply link");
        return true;

      case "m":
        event.preventDefault();
        openLink(getMoreLink(), "No more link");
        return true;

      case "u":
        event.preventDefault();
        goHome();
        return true;

      default:
        return false;
    }
  };

  const handleCommentTreeNavigation = (event) => {
    if (!isCommentPage()) return false;

    switch (event.key) {
      case "h":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        moveToIndex(findParentIndex(), "No parent");
        return true;

      case "n":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        selectCommentLink(1);
        return true;

      case "b":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        selectCommentLink(-1);
        return true;

      case "p":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        openLink(getSelectedCommentLink({ selectFirst: true }), "No link in comment", "private");
        return true;

      case "l":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        moveToIndex(findFirstChildIndex(), "No child");
        return true;

      case "J":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        moveToIndex(findNextSiblingIndex(), "No next sibling");
        return true;

      case "K":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        moveToIndex(findPreviousSiblingIndex(), "No previous sibling");
        return true;

      case "]":
        event.preventDefault();
        if (catchUpToTopLevelViewport(1)) return true;
        moveToIndex(findNextTopLevelIndex(), "No next thread");
        return true;

      case "[":
        event.preventDefault();
        if (catchUpToTopLevelViewport(-1)) return true;
        moveToIndex(findPreviousTopLevelIndex(), "No previous thread");
        return true;

      case "x":
        event.preventDefault();
        if (catchUpToViewport()) return true;
        toggleCurrentCommentCollapse();
        return true;

      default:
        return false;
    }
  };

  const onKeyDown = (event) => {
    if (isTyping()) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (handleGlobalShortcuts(event)) return;

    if (!state.enabled) return;

    if (handleJumpInput(event)) return;

    normalizeSelection();

    if (handleCommentTreeNavigation(event)) return;
    if (handleStoryOrCommentNavigation(event)) return;
  };

  const onClick = () => {
    clearJumpBuffer();

    setManagedTimeout(() => {
      normalizeSelection();
    }, 0);
  };

  const onPageHide = () => {
    clearJumpBuffer();
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      clearJumpBuffer();
    }
  };

  const onWindowBlur = () => {
    clearJumpBuffer();
  };

  const cleanup = () => {
    clearJumpBuffer();
    clearManagedTimers();

    state.controller.abort();

    clearSelection();
    resetCommentLinkSelection();

    removeElementById(STYLE_ID);
    removeElementById(HELP_ID);
    removeElementById(STATUS_ID);
    removeElementById(NUDGE_ID);
    removeElementById(JUMP_ID);

    if (window[INSTANCE_KEY]?.cleanup === cleanup) {
      delete window[INSTANCE_KEY];
    }
  };

  const init = () => {
    window[INSTANCE_KEY] = { cleanup };

    injectStyle();

    document.addEventListener("keydown", onKeyDown, { signal });
    document.addEventListener("click", onClick, { signal });
    document.addEventListener("visibilitychange", onVisibilityChange, { signal });

    window.addEventListener("pagehide", onPageHide, { signal });
    window.addEventListener("blur", onWindowBlur, { signal });

    if (getItems().length > 0) {
      selectIndex(0, { scroll: false });
    }
  };

  init();
})();
