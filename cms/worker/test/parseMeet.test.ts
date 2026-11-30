import { describe, expect, it } from "vitest";
import { parseMeet } from "../src/reclub/parseMeet";

const img = (n: number) => `<div><img class="x" src="https://assets.reclub.co/user-avatars/${n}.webp"></div>`;
const person = (h: string, n: string, id: number) => `<a href="/players/@${h}" class="p-1">${img(id)}<p>${n}</p></a>`;
const guest = (n: string, id: number) => `<div>${img(id)}<div><p>+1</p></div><p>${n}</p></div>`;
const row = (h: string, n: string, id: number) => `<div><p>1</p><a href="/players/@${h}">${img(id)}</a><a href="/players/@${h}" class="b">${n}</a></div>`;
const page = (extra = "") => `<title>Tue &amp; Fun</title><p class="s">Per Player</p><span class="x">₱1,150.50</span>
  <div>Hosted By</div><div>${person("rico", "Coach Rico", 9)}</div>
  <p class="f">Confirmed <span>· 3</span></p><div>${person("ana-1", "Ana &amp; Co", 1)}${guest("Ton", 2)}${person("ben", "Ben", 3)}</div>
  <p class="f">Waitlisted · 2</p>${row("kim", "Kim", 4)}${guest("Erma", 5)}${extra}
  <div id="MeetStatus_bar">+1 nope</div><footer><a href="/players/@ad">Ad</a></footer><script>["Requested · 9"]</script>`;

describe("parseMeet", () => {
  it("reads every group, hosts and fee in centavos", () => {
    const m = parseMeet(page());
    expect(m.title).toBe("Tue & Fun");
    expect(m.fee).toBe(115050);
    expect(m.hosts.map((p) => p.handle)).toEqual(["rico"]);
    expect(m.players.map((p) => [p.name, p.handle, p.guest])).toEqual([["Ana & Co", "ana-1", false], ["Ton", null, true], ["Ben", "ben", false]]);
    expect(m.sections.waitlisted.players.map((p) => p.name)).toEqual(["Kim", "Erma"]);
    expect(m.sections.waitlisted.players[0]!.avatar).toContain("/4.webp");
    expect(m.sections.requested.players).toEqual([]);
  });
  it("keeps Requested and Maybe out of the waitlist", () => {
    const m = parseMeet(page(`<p>Requested · 1</p>${row("req", "Req", 6)}<p>Maybe · 1</p>${row("may", "May", 7)}`));
    expect(m.sections.waitlisted.players).toHaveLength(2);
    expect(m.sections.requested.players.map((p) => p.name)).toEqual(["Req"]);
  });
  it("reads the slot limit from the embedded page data", () => {
    const nuxt = (json: string) => page() + `<script type="application/json" id="__NUXT_DATA__">${json}</script>`;
    expect(parseMeet(nuxt('[{"a":1},{"referenceCode":2,"numPlayers":3},"YEMMG8",40]')).slots).toBe(40);
    expect(parseMeet(nuxt('[{"referenceCode":1,"numPlayers":2},"X",null]')).slots).toBeNull();
    expect(parseMeet(nuxt("{broken")).slots).toBeNull();
    expect(parseMeet(page()).slots).toBeNull();
  });
  it("returns empty groups when the page has none", () => {
    expect(parseMeet("<title>x</title>")).toMatchObject({ count: 0, players: [], hosts: [], fee: null });
  });
});
