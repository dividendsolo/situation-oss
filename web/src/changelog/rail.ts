export const TOP_SLACK = 40;

export function currentDay(
  sections: { id: string; top: number }[],
  atBottom: boolean,
) {
  let id = sections[0]?.id;
  for (const section of sections) {
    if (section.top <= TOP_SLACK) id = section.id;
    else break;
  }
  if (atBottom) id = sections[sections.length - 1]?.id ?? id;
  return id;
}

export function railScroll(
  rail: { scrollTop: number; clientHeight: number },
  link: { top: number; height: number },
) {
  if (link.top < rail.scrollTop) return link.top;
  if (link.top + link.height > rail.scrollTop + rail.clientHeight)
    return link.top + link.height - rail.clientHeight;
  return rail.scrollTop;
}
