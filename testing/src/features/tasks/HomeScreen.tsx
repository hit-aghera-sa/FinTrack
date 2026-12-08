// src/screens/HomeScreen.tsx
//
// THE APPROVED LOOK OF / — converted mechanically from the Mockup Preview the client
// signed off. Every class and element here is theirs, and every word and row defaults to theirs.
// This file is FIXED: behaviour belongs in the container beside it, which passes the real data
// through the props below and decides what to show while data loads, when it is empty, and when
// it fails. Changing the markup here changes what the client approved.
import type { FormEventHandler, MouseEventHandler } from 'react';

/** The words on /. Each one left out shows the approved word, quoted beside it. */
export interface HomeScreenText {
  /** "My Tasks" */
  readonly h1?: string;
  /** "New task" */
  readonly newTaskLabel?: string;
  /** "Add task" */
  readonly addTaskButton?: string;
  /** "4 tasks left" */
  readonly count?: string;
  /** "No tasks yet — add your first one above." */
  readonly empty?: string;
}

/** One <li> of the list, in shape 0 (the default). A field with a quoted default may be left out. */
export interface HomeScreenList1Item0 {
  readonly v?: 0;
  readonly rowId: string;
  /** This row's own id, name or label: unique per row (from its record's key). */
  readonly inputAriaLabel: string;
  readonly title: string;
  readonly btnVwAction: string;
  /** This row's own id, name or label: unique per row (from its record's key). */
  readonly btnAriaLabel: string;
  /** "Edit" */
  readonly btn?: string;
  readonly btnVwAction2: string;
  /** This row's own id, name or label: unique per row (from its record's key). */
  readonly btnAriaLabel2: string;
  /** "Delete" */
  readonly btn2?: string;
}
/** One <li> of the list, in shape 1. A field with a quoted default may be left out. */
export interface HomeScreenList1Item1 {
  readonly v: 1;
  readonly rowId: string;
  /** This row's own id, name or label: unique per row (from its record's key). */
  readonly inputAriaLabel: string;
  readonly title: string;
  readonly btnVwAction: string;
  /** This row's own id, name or label: unique per row (from its record's key). */
  readonly btnAriaLabel: string;
  /** "Edit" */
  readonly btn?: string;
  readonly btnVwAction2: string;
  /** This row's own id, name or label: unique per row (from its record's key). */
  readonly btnAriaLabel2: string;
  /** "Delete" */
  readonly btn2?: string;
}
export type HomeScreenList1Item = HomeScreenList1Item0 | HomeScreenList1Item1;
/** The approved rows: what `list1` shows when it is not given. */
const HOME_SCREEN_LIST1: readonly HomeScreenList1Item[] = [
  { rowId: "6", inputAriaLabel: "Mark done: Book dentist appointment", title: "Book dentist appointment", btnVwAction: "edit-book-dentist-appointment", btnAriaLabel: "Edit Book dentist appointment", btnVwAction2: "delete-book-dentist-appointment", btnAriaLabel2: "Delete Book dentist appointment" },
  { rowId: "5", inputAriaLabel: "Mark done: Reply to Priya about the weekend trip", title: "Reply to Priya about the weekend trip", btnVwAction: "edit-reply-to-priya-about-the-weekend-tr", btnAriaLabel: "Edit Reply to Priya about the weekend trip", btnVwAction2: "delete-reply-to-priya-about-the-weekend", btnAriaLabel2: "Delete Reply to Priya about the weekend trip" },
  { v: 1, rowId: "4", inputAriaLabel: "Mark done: Pick up dry cleaning", title: "Pick up dry cleaning", btnVwAction: "edit-pick-up-dry-cleaning", btnAriaLabel: "Edit Pick up dry cleaning", btnVwAction2: "delete-pick-up-dry-cleaning", btnAriaLabel2: "Delete Pick up dry cleaning" },
  { rowId: "3", inputAriaLabel: "Mark done: Buy groceries: milk, eggs, spinach", title: "Buy groceries: milk, eggs, spinach", btnVwAction: "edit-buy-groceries-milk-eggs-spinach", btnAriaLabel: "Edit Buy groceries: milk, eggs, spinach", btnVwAction2: "delete-buy-groceries-milk-eggs-spinach", btnAriaLabel2: "Delete Buy groceries: milk, eggs, spinach" },
  { v: 1, rowId: "2", inputAriaLabel: "Mark done: Renew car insurance", title: "Renew car insurance", btnVwAction: "edit-renew-car-insurance", btnAriaLabel: "Edit Renew car insurance", btnVwAction2: "delete-renew-car-insurance", btnAriaLabel2: "Delete Renew car insurance" },
  { rowId: "1", inputAriaLabel: "Mark done: Water the balcony plants", title: "Water the balcony plants", btnVwAction: "edit-water-the-balcony-plants", btnAriaLabel: "Edit Water the balcony plants", btnVwAction2: "delete-water-the-balcony-plants", btnAriaLabel2: "Delete Water the balcony plants" },
];

/**
 * What / shows. Every prop is optional: left out, the screen is the approved mockup. The container beside
 * this file passes the real words and rows, and handles the events that bubble up from every control here.
 */
export interface HomeScreenProps {
  readonly text?: HomeScreenText;
  readonly list1?: readonly HomeScreenList1Item[];
  readonly onClick?: MouseEventHandler<HTMLElement>;
  readonly onSubmit?: FormEventHandler<HTMLElement>;
  readonly onChange?: FormEventHandler<HTMLElement>;
  readonly onInput?: FormEventHandler<HTMLElement>;
}

export function HomeScreen(props: HomeScreenProps = {}): JSX.Element {
  const t: HomeScreenText = props.text ?? {};
  return (
    <section data-screen="/" onClick={props.onClick} onSubmit={props.onSubmit} onChange={props.onChange} onInput={props.onInput}>

      <main>{' '}<h1>{t.h1 ?? "My Tasks"}</h1>{' '}<div data-vw-fields="" className="card add-form">{' '}<div className="field">{' '}<label htmlFor="newTask">{t.newTaskLabel ?? "New task"}</label>{' '}<input name="new-task" type="text" id="newTask" autoComplete="off" placeholder="What do you need to do?" />{' '}</div>{' '}<button data-vw-action="add-task" data-vw-submit="" type="button" className="btn btn-primary" id="addBtn">{t.addTaskButton ?? "Add task"}</button>{' '}</div>{' '}<div className="count" id="count" aria-live="polite">{t.count ?? "4 tasks left"}</div>{' '}<div className="card">{' '}<ul className="list" id="list">{(props.list1 ?? HOME_SCREEN_LIST1).map((r, i) => r.v === 1 ? (<li key={i} data-vw-row={i} data-vw-list="list1" data-vw-fields="" className="task done" data-id={r.rowId}><input name="mark-done" data-vw-action="mark-done" type="checkbox" data-act="toggle" aria-label={r.inputAriaLabel} defaultChecked /><span className="title">{r.title}</span><span className="actions"><button data-vw-action={r.btnVwAction} data-vw-submit="" type="button" className="btn btn-sm" data-act="edit" aria-label={r.btnAriaLabel}>{r.btn ?? "Edit"}</button><button data-vw-action={r.btnVwAction2} data-vw-submit="" type="button" className="btn btn-sm btn-quiet" data-act="delete" aria-label={r.btnAriaLabel2}>{r.btn2 ?? "Delete"}</button></span></li>) : (<li key={i} data-vw-row={i} data-vw-list="list1" data-vw-fields="" className="task" data-id={r.rowId}><input name="mark-done" data-vw-action="mark-done" type="checkbox" data-act="toggle" aria-label={r.inputAriaLabel} /><span className="title">{r.title}</span><span className="actions"><button data-vw-action={r.btnVwAction} data-vw-submit="" type="button" className="btn btn-sm" data-act="edit" aria-label={r.btnAriaLabel}>{r.btn ?? "Edit"}</button><button data-vw-action={r.btnVwAction2} data-vw-submit="" type="button" className="btn btn-sm btn-quiet" data-act="delete" aria-label={r.btnAriaLabel2}>{r.btn2 ?? "Delete"}</button></span></li>))}</ul>{' '}<div className="empty hidden" id="empty">{t.empty ?? "No tasks yet — add your first one above."}</div>{' '}</div>{' '}</main>
    
    </section>
  );
}

export default HomeScreen;
