<div align="center"><h1><img width="56" alt="" src="icons/icon.svg"> <div>Middle Mouse Button Scroll</div></h1></div>

<div align="center">
  <i>Hold the wheel and drift</i><br>
  <i>Further out, the world runs fast</i><br>
  <i>Let go, it is still</i>
</div>

### Usage

- Hold the middle mouse button and move the mouse to scroll. Release the button to stop.
- Or click the middle mouse button once and move the mouse to scroll. Click any button, press any key or turn the wheel to stop.
- The further the cursor is from the starting point, the faster the page scrolls.
- Middle clicks on links still open them in a new tab.
- Click the extension's toolbar button to disable or enable it for the current site.

### Installation

The extension is for Chromium based browsers. Firefox already has this feature natively: enable "Use autoscrolling" in its settings.

1. Download the source code of this repository.
2. In your browser go to [chrome://extensions/](chrome://extensions/) or [vivaldi:extensions/](vivaldi://extensions/).
3. Enable the "Developer Mode".
4. Click the "Load Unpacked" button.
5. Select the directory of the downloaded extension.
6. Reload the tabs which are already open.

### How it works

A [content script] saves the position of a middle mouse button press and looks up the closest scrollable element for each direction. While the mouse moves, it scrolls these elements on every animation frame, with a speed proportional to the distance from the saved position. A [background script] stores the sites on which the extension is disabled and updates the toolbar button.

### Limitations

- The browser's PDF viewer is off limits for extensions. It has its own scrolling: hold the middle mouse button and drag the page.
- Scrolling which starts inside an iframe only scrolls the content of that iframe.
- Browsers don't run extensions on internal pages and in their extension stores.

[content script]: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
[background script]: https://developer.chrome.com/docs/extensions/develop/concepts/service-workers
