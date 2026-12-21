import "./openCinema.css";

import { useEffect, useRef, useState } from "react";
import {
  HashRouter,
  Link,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";

import { type Film, films } from "./films";

function FilmDetails({ film }: { film: Film }) {
  return (
    <p className="open-cinema-meta">
      {film.year} · {film.minutes} min · {film.genre}
    </p>
  );
}

function Catalog({
  query,
  setQuery,
}: {
  query: string;
  setQuery: (value: string) => void;
}) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = films.filter((film) => {
    const text = [film.title, film.year, film.genre, film.description]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });

  return (
    <>
      <section className="open-cinema-hero" aria-labelledby="open-cinema-title">
        <p className="open-cinema-kicker">The open film collection</p>
        <h1 id="open-cinema-title">Open Cinema</h1>
        <p>
          A small collection of complete Blender shorts, available under
          Creative Commons. No TMDB key, account or extension needed.
        </p>
      </section>
      <section aria-labelledby="open-cinema-films">
        <h2 id="open-cinema-films">Browse films</h2>
        <label className="open-cinema-search">
          Search films
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Try a title, genre or year"
          />
        </label>
        <p className="open-cinema-meta" role="status">
          {matches.length === 0
            ? "No films match your search. Try a different title, genre or year."
            : `${matches.length} ${matches.length === 1 ? "film" : "films"}`}
        </p>
        {matches.length > 0 && (
          <ul className="open-cinema-grid">
            {matches.map((film) => (
              <li key={film.id}>
                <article className={`open-cinema-card open-cinema-${film.id}`}>
                  <div className="open-cinema-card-art" aria-hidden="true">
                    ▶
                  </div>
                  <div className="open-cinema-card-content">
                    <FilmDetails film={film} />
                    <h3>{film.title}</h3>
                    <p>{film.description}</p>
                    <Link
                      className="open-cinema-watch"
                      to={`/open-cinema/${film.id}`}
                    >
                      Watch{" "}
                      <span className="open-cinema-sr-only">{film.title}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function FilmPlayer({ film }: { film: Film }) {
  const [failed, setFailed] = useState(false);

  return (
    <>
      <FilmDetails film={film} />
      <h1>{film.title}</h1>
      <p>{film.description}</p>
      {/* The upstream MP4s do not ship with a browser-ready caption track. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        className="open-cinema-player"
        aria-label={film.title}
        src={film.videoUrl}
        controls
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
      >
        Your browser does not support HTML video.
      </video>
      {failed && (
        <p role="alert">
          The player could not load this film. Try opening the source MP4.
        </p>
      )}
      <p>
        <a href={film.projectUrl}>Original film project</a> ·{" "}
        <a href={film.videoUrl}>Open MP4 directly</a>
      </p>
      <p>
        Film by {film.credit}. Licensed under{" "}
        <a href={film.licenseUrl}>{film.license}</a>.
      </p>
    </>
  );
}

function WatchFilm() {
  const { id } = useParams();
  const film = films.find((entry) => entry.id === id);

  return (
    <section className="open-cinema-watch-page">
      <Link className="open-cinema-back" to="/">
        <span aria-hidden="true">←</span> Back to films
      </Link>
      {film ? (
        <FilmPlayer key={film.id} film={film} />
      ) : (
        <>
          <h1>Film not found</h1>
          <p>This film is not in the Open Cinema collection.</p>
        </>
      )}
    </section>
  );
}

function CinemaLayout() {
  const [query, setQuery] = useState("");
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      main.current?.focus();
      main.current?.scrollIntoView?.();
    }
  }, [pathname]);

  return (
    <div className="open-cinema">
      <header className="open-cinema-shell open-cinema-header">
        <Link to="/" className="open-cinema-brand">
          AfterStream
        </Link>
        <span>Open Cinema</span>
      </header>
      <main className="open-cinema-shell" ref={main} tabIndex={-1}>
        <Routes>
          <Route path="/open-cinema/:id" element={<WatchFilm />} />
          <Route
            path="*"
            element={<Catalog query={query} setQuery={setQuery} />}
          />
        </Routes>
      </main>
    </div>
  );
}

export default function OpenCinema() {
  return (
    <HashRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <CinemaLayout />
    </HashRouter>
  );
}
