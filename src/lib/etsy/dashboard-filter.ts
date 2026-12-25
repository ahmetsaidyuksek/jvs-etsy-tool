type Choice = {id:string; name:string};

// Only accept IDs from the current owner's live, authorized list. This filter
// never participates in the workspace selection or in mutation authorization.
export function dashboardFilter(shops:Choice[], selectedId:string|null, requested:unknown) {
  const ids = new Set(shops.map(shop => shop.id));
  const initial = selectedId && ids.has(selectedId) ? selectedId : "all";
  const value = typeof requested === "string" && (requested === "all" || ids.has(requested))
    ? requested : initial;
  return {value, shops};
}

export function summaryLink(value:string, range:{from:string;to:string;preset:string}) {
  const params = new URLSearchParams({summary:value});
  if (range.preset === "custom") {
    params.set("from",range.from);
    params.set("to",range.to);
  } else params.set("p",range.preset);
  return "/?" + params;
}
