// src/features/tasks/HomePage.tsx
//
// THE CONTAINER OF / — generated mechanically and FIXED, like the approved screen beside it: a write to
// it is discarded. It shows the approved screen with the data its behaviour loads, a skeleton of the same screen
// while it loads, a note when it is empty and an alert when it fails, and hands every control and form on the
// screen to the behaviour's act(). The one file for / that is yours: HomeBehaviour.ts.
import { useScreen } from '../../screen-kit';
import behaviour, { type HomeData } from './HomeBehaviour';
import { HomeScreen } from './HomeScreen';

const OPTIONS = { route: "/", lists: ['list1'], fieldErrorClass: "vw-field-error" } as const;

export function HomePage(): JSX.Element {
  const screen = useScreen<HomeData>(behaviour, OPTIONS);
  if (screen.state === 'loading') {
    return (
      <div className="vw-loading" aria-busy="true" data-testid="home-loading">
        <HomeScreen />
      </div>
    );
  }
  if (screen.state === 'error') {
    return (
      <div className="vw-alert" role="alert" data-testid="home-error">
        <p>{screen.error}</p>
        <button type="button" className="btn" data-testid="home-retry" onClick={screen.reload}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <>
      {screen.notice === null ? null : (
        <div
          className={screen.notice.kind === 'error' ? "vw-alert" : "vw-alert"}
          role={screen.notice.kind === 'error' ? 'alert' : 'status'}
          data-testid="home-notice"
        >
          {screen.notice.text}
        </div>
      )}
      <HomeScreen text={screen.data?.text} list1={screen.state === 'empty' ? [] : screen.data?.list1} onClick={screen.onClick} onSubmit={screen.onSubmit} onChange={screen.onChange} />
      {screen.state === 'empty' ? (
        <p className="empty" data-testid="home-empty">
          Nothing here yet.
        </p>
      ) : null}
    </>
  );
}

export default HomePage;
