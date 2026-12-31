import { useEffect, useState } from "react";
import { local, tabStore } from "../storage.ts";
import { readFilters } from "./filters.ts";
export function useBoardFilters(
  user: string,
  projectId: string,
  page: string,
  mine: boolean,
) {
  const storageKey = `layout:${user}:${projectId}`;
  const [layoutId, setLayoutId] = useState(
    () => local.getItem(storageKey) ?? "",
  );
  const key = `filters:${user}:${projectId}:${page}`;
  const viewKey = `my-work:${user}:${projectId}`;
  const [agenda, setAgenda] = useState(
    () => mine && local.getItem(viewKey) !== "board",
  );
  const [extra, setExtra] = useState(() => readFilters(`${key}:extra`));
  const activeFilters = Object.values(extra).some(Boolean);
  useEffect(() => {
    tabStore.setItem(`${key}:extra`, JSON.stringify(extra));
  }, [key, extra]);
  const [sprint, setSprint] = useState(
    () => tabStore.getItem(`${key}:sprint`) ?? "",
  );

  const [query, setQuery] = useState(
    () => tabStore.getItem(`${key}:query`) ?? "",
  );
  const [archive, setArchive] = useState(
    () => tabStore.getItem(`${key}:archive`) === "true",
  );
  useEffect(() => {
    tabStore.setItem(`${key}:sprint`, sprint);
    tabStore.setItem(`${key}:query`, query);
    tabStore.setItem(`${key}:archive`, String(archive));
  }, [key, sprint, query, archive]);

  function chooseLayout(id: string) {
    setLayoutId(id);
    if (id) local.setItem(storageKey, id);
    else local.removeItem(storageKey);
  }
  function chooseView(view: "board" | "agenda") {
    setAgenda(view === "agenda");
    local.setItem(viewKey, view);
  }
  return {
    layoutId,
    chooseLayout,
    key,
    agenda,
    chooseView,
    extra,
    setExtra,
    activeFilters,
    sprint,
    setSprint,
    query,
    setQuery,
    archive,
    setArchive,
  };
}
