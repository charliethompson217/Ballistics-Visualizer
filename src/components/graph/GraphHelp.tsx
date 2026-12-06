import { useId, useRef } from 'react'
import { Icon } from '../Icon'

export function GraphHelp() {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  return (
    <>
      <button type="button" className="control-button" aria-haspopup="dialog" onClick={() => dialogRef.current?.showModal()}>
        <Icon name="help" size={16} />Help
      </button>
      <dialog ref={dialogRef} className="graph-help" aria-labelledby={titleId}>
        <form method="dialog" className="graph-help__heading">
          <h2 id={titleId}>Graph help</h2>
          <button type="submit" className="control-button" aria-label="Close graph help"><Icon name="close" size={16} /></button>
        </form>

        <section>
          <h3>Scroll over a graph</h3>
          <dl className="graph-help__shortcuts">
            <dt>Scroll</dt>
            <dd>Move up or down the page.</dd>
            <dt><kbd>Shift</kbd> + scroll</dt>
            <dd>Pan left or right within the selected range. Zoom in first to make room to pan.</dd>
            <dt><kbd>Ctrl</kbd> or <kbd>⌘ Command</kbd> + scroll</dt>
            <dd>Zoom in or out around the pointer.</dd>
            <dt><kbd>Shift</kbd> + (<kbd>Ctrl</kbd> or <kbd>⌘ Command</kbd>) + scroll</dt>
            <dd>Pan and zoom together. Hold Shift along with either zoom key.</dd>
          </dl>
          <p className="graph-help__wheel-note">Release the modifier to return to page scrolling on your next wheel or trackpad movement.</p>
        </section>

        <section>
          <h3>Set the visible range</h3>
          <p>Click and drag horizontally across a graph to zoom into that interval. Use <strong>Reset</strong> to return to the full selected range. Pick a <strong>Range</strong> preset or enter your own <strong>From</strong> and <strong>To</strong> values to change that range. The line graphs share the same horizontal scale.</p>
        </section>

        <section>
          <h3>Read the cursor guides</h3>
          <p>Move the pointer over a line graph to see its x and y coordinates along the axes. The vertical guide shares the same x coordinate across graphs. The horizontal guide reads the y coordinate in the current graph’s units. Use <strong>Cursor guides</strong> to show or hide both lines and their values.</p>
        </section>

        <section>
          <h3>Arrange the graphs</h3>
          <p>Open <strong>Graphs</strong> to show or hide views, drag them into a different order, or change their height together. Drag the handle below a graph to resize it. Double-click the handle to switch between compact and full height.</p>
        </section>
      </dialog>
    </>
  )
}
