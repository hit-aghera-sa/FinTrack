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
  /** "3 tasks left to do" */
  readonly countSpan?: string;
  /** "5 total" */
  readonly badge?: string;
  /** "Book dentist appointment for next month" */
  readonly title?: string;
  /** "Edit" */
  readonly editButton?: string;
  /** "Delete" */
  readonly deleteButton?: string;
  /** "Pick up groceries: oats, spinach, lemons, olive oil and a..." */
  readonly title2?: string;
  /** "Edit" */
  readonly editButton2?: string;
  /** "Delete" */
  readonly deleteButton2?: string;
  /** "Reply to Priya about the weekend hike" */
  readonly title3?: string;
  /** "Edit" */
  readonly editButton3?: string;
  /** "Delete" */
  readonly deleteButton3?: string;
  /** "No tasks yet — add your first one above." */
  readonly empty?: string;
}

/** One <li> of the list, in shape 0 (the default). A field with a quoted default may be left out. */
export interface HomeScreenList1Item0 {
  readonly v?: 0;
  readonly title: string;
  /** "Edit" */
  readonly btn?: string;
  /** "Delete" */
  readonly btn2?: string;
}
/** One <li> of the list, in shape 1. A field with a quoted default may be left out. */
export interface HomeScreenList1Item1 {
  readonly v: 1;
  readonly title: string;
  /** "Edit" */
  readonly btn?: string;
  /** "Delete" */
  readonly btn2?: string;
}
export type HomeScreenList1Item = HomeScreenList1Item0 | HomeScreenList1Item1;
/** The approved rows: what `list1` shows when it is not given. */
const HOME_SCREEN_LIST1: readonly HomeScreenList1Item[] = [
  { title: "Renew library books" },
  { v: 1, title: "Water the plants" },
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

      <h1>{t.h1 ?? "My Tasks"}</h1>{' '}<div className="card add-form">{' '}<label htmlFor="new-task">{t.newTaskLabel ?? "New task"}</label>{' '}<div data-vw-fields="" className="add-row">{' '}<input name="new-task" id="new-task" className="input" type="text" maxLength={500} autoComplete="off" />{' '}<button data-vw-action="add-task" data-vw-submit="" type="button" className="btn primary" id="add-btn">{t.addTaskButton ?? "Add task"}</button>{' '}</div>{' '}</div>{' '}<div className="count"><span id="counter">{t.countSpan ?? "3 tasks left to do"}</span><span className="badge" id="total-badge">{t.badge ?? "5 total"}</span></div>{' '}<div className="card">{' '}<ul className="list" id="task-list"><li data-vw-fields="" className="task done" data-id="1"><input name="mark-book-dentist-appointment-for-next-m" type="checkbox" data-act="toggle" aria-label="Mark 'Book dentist appointment for next month' as done" defaultChecked /><span className="title">{t.title ?? "Book dentist appointment for next month"}</span><div className="actions"><button data-vw-action="edit" data-vw-submit="" type="button" className="btn small" data-act="edit">{t.editButton ?? "Edit"}</button><button data-vw-action="delete" data-vw-submit="" type="button" className="btn small" data-act="delete">{t.deleteButton ?? "Delete"}</button></div></li><li data-vw-fields="" className="task" data-id="2"><input name="mark-pick-up-groceries-oats-spinach-lemo" type="checkbox" data-act="toggle" aria-label="Mark 'Pick up groceries: oats, spinach, lemons, olive oil and a loaf of sourdough from the bakery on Elm Street' as done" /><span className="title">{t.title2 ?? "Pick up groceries: oats, spinach, lemons, olive oil and a loaf of sourdough from the bakery on Elm Street"}</span><div className="actions"><button data-vw-action="edit" data-vw-submit="" type="button" className="btn small" data-act="edit">{t.editButton2 ?? "Edit"}</button><button data-vw-action="delete" data-vw-submit="" type="button" className="btn small" data-act="delete">{t.deleteButton2 ?? "Delete"}</button></div></li><li data-vw-fields="" className="task" data-id="3"><input name="mark-reply-to-priya-about-the-weekend-hi" type="checkbox" data-act="toggle" aria-label="Mark 'Reply to Priya about the weekend hike' as done" /><span className="title">{t.title3 ?? "Reply to Priya about the weekend hike"}</span><div className="actions"><button data-vw-action="edit" data-vw-submit="" type="button" className="btn small" data-act="edit">{t.editButton3 ?? "Edit"}</button><button data-vw-action="delete" data-vw-submit="" type="button" className="btn small" data-act="delete">{t.deleteButton3 ?? "Delete"}</button></div></li>{(props.list1 ?? HOME_SCREEN_LIST1).map((r, i) => r.v === 1 ? (<li key={i} data-vw-row={i} data-vw-list="list1" data-vw-fields="" className="task" data-id="5"><input name="mark-water-the-plants-as-done" type="checkbox" data-act="toggle" aria-label="Mark 'Water the plants' as done" /><span className="title">{r.title}</span><div className="actions"><button data-vw-action="edit" data-vw-submit="" type="button" className="btn small" data-act="edit">{r.btn ?? "Edit"}</button><button data-vw-action="delete" data-vw-submit="" type="button" className="btn small" data-act="delete">{r.btn2 ?? "Delete"}</button></div></li>) : (<li key={i} data-vw-row={i} data-vw-list="list1" data-vw-fields="" className="task done" data-id="4"><input name="mark-renew-library-books-as-done" type="checkbox" data-act="toggle" aria-label="Mark 'Renew library books' as done" defaultChecked /><span className="title">{r.title}</span><div className="actions"><button data-vw-action="edit" data-vw-submit="" type="button" className="btn small" data-act="edit">{r.btn ?? "Edit"}</button><button data-vw-action="delete" data-vw-submit="" type="button" className="btn small" data-act="delete">{r.btn2 ?? "Delete"}</button></div></li>))}</ul>{' '}<div className="empty hidden" id="empty">{t.empty ?? "No tasks yet — add your first one above."}</div>{' '}</div>
    
    </section>
  );
}

export default HomeScreen;
