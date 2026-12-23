import {useRef} from "react";
import {useClubs, useMeta} from "../lib/data";
import {teamHref} from "../lib/route";
import css from "./ClubPicker.module.css";
import {Logo} from "./ui";

/** Favorite clubs as tabs on the board, and every other club a tap away. */
export function ClubPicker({teamId}: {teamId: number}) {
  const {clubs, favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  const dialog = useRef<HTMLDialogElement>(null);
  const extra = !favorites.includes(teamId);
  const tabs = extra ? [...favorites, teamId] : favorites;
  const divisions = Map.groupBy(clubs.toSorted((a, b) => a.nickname.localeCompare(b.nickname)), (item) => item.division);
  const current = (id: number) => (id === teamId ? "page" : undefined);
  return (
    <>
      <nav className={`${css.row} ${extra ? css.crowded : ""}`} aria-label="Teams">
        {tabs.map((id) => {
          const {abbreviation, nickname} = club(id)!;
          return (
            <a key={id} href={teamHref(abbreviation)} aria-current={current(id)}>
              <Logo teamId={id} size={22} />
              <span className={css.long}>{nickname}</span><abbr title={nickname}>{abbreviation}</abbr>
            </a>
          );
        })}
        <button type="button" onClick={() => dialog.current!.showModal()}><span>All<span className={css.rest}> teams</span></span></button>
      </nav>
      <dialog
        ref={dialog} className={css.dialog} aria-label="Choose a team"
        // A click on the backdrop, or on a team, closes the list.
        onClick={(event) => { if (event.target === dialog.current || (event.target as Element).closest("a")) dialog.current!.close(); }}
      >
        <header>
          <h2>All teams</h2>
          <button type="button" onClick={() => dialog.current!.close()}>Close</button>
        </header>
        <div className={css.divisions}>
          {[...divisions].toSorted(([a], [b]) => a.localeCompare(b)).map(([division, members]) => (
            <section key={division}>
              <h3>{division}</h3>
              <ul>
                {members.map((item) => (
                  <li key={item.team_id}>
                    <a href={teamHref(item.abbreviation)} aria-current={current(item.team_id)}>
                      <Logo teamId={item.team_id} size={24} />{item.nickname}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
