"""
scraper.py — Episode summary scraper
Fetches per-episode plot summaries from Wikipedia and MyDramaList.

Run this on your own machine (not in a restricted environment).

Usage
-----
    python scraper.py                        # scrape all DRAMA_URLS
    python scraper.py --drama "Goblin"       # scrape one drama
    python scraper.py --out summaries.json   # custom output path

Output
------
    summaries.json   {drama_name: [ep1_text, ep2_text, ...]}

Then feed into encoder.py:
    python encoder.py --input summaries.json --out encoded.json
"""

import json
import time
import argparse
import re
from pathlib import Path

import requests
from bs4 import BeautifulSoup


# ── Drama source map ──────────────────────────────────────────────────────────
# Two source strategies per drama:
#   "wiki"  — Wikipedia episode list page (has structured synopsis tables)
#   "mdl"   — MyDramaList episode list page (requires heavier parsing)
# Wikipedia is preferred: cleaner, more consistent HTML structure.

DRAMA_SOURCES = {
    "CrashLandingOnYou": {
        "wiki": "https://en.wikipedia.org/wiki/Crash_Landing_on_You",
        "mdl":  "https://mydramalist.com/669-crash-landing-on-you/episodes",
    },
    "Goblin": {
        "wiki": "https://en.wikipedia.org/wiki/Goblin_(TV_series)",
        "mdl":  "https://mydramalist.com/18452-goblin/episodes",
    },
    "MyLoveFromTheStar": {
        "wiki": "https://en.wikipedia.org/wiki/My_Love_from_the_Star",
        "mdl":  "https://mydramalist.com/7409-my-love-from-the-star/episodes",
    },
    "DescendantsOfTheSun": {
        "wiki": "https://en.wikipedia.org/wiki/Descendants_of_the_Sun",
        "mdl":  "https://mydramalist.com/14290-descendants-of-the-sun/episodes",
    },
    "BusinessProposal": {
        "wiki": "https://en.wikipedia.org/wiki/A_Business_Proposal",
        "mdl":  "https://mydramalist.com/77028-a-business-proposal/episodes",
    },
    "HometownChaChaCha": {
        "wiki": "https://en.wikipedia.org/wiki/Hometown_Cha-Cha-Cha",
        "mdl":  "https://mydramalist.com/77310-hometown-cha-cha-cha/episodes",
    },
    "WhatWrongSecretaryKim": {
        "wiki": "https://en.wikipedia.org/wiki/What%27s_Wrong_with_Secretary_Kim",
        "mdl":  "https://mydramalist.com/24803-whats-wrong-with-secretary-kim/episodes",
    },
    "ItsOkayNotOkay": {
        "wiki": "https://en.wikipedia.org/wiki/It%27s_Okay_to_Not_Be_Okay",
        "mdl":  "https://mydramalist.com/68609-its-okay-to-not-be-okay/episodes",
    },
    "Reply1988": {
        "wiki": "https://en.wikipedia.org/wiki/Reply_1988",
        "mdl":  "https://mydramalist.com/15725-reply-1988/episodes",
    },
    "StartUp": {
        "wiki": "https://en.wikipedia.org/wiki/Start-Up_(TV_series)",
        "mdl":  "https://mydramalist.com/72245-start-up/episodes",
    },
    "Vincenzo": {
        "wiki": "https://en.wikipedia.org/wiki/Vincenzo_(TV_series)",
        "mdl":  "https://mydramalist.com/72789-vincenzo/episodes",
    },
    "TheKingEternalMonarch": {
        "wiki": "https://en.wikipedia.org/wiki/The_King:_Eternal_Monarch",
        "mdl":  "https://mydramalist.com/58045-the-king-eternal-monarch/episodes",
    },
    "OurBlues": {
        "wiki": "https://en.wikipedia.org/wiki/Our_Blues_(TV_series)",
        "mdl":  "https://mydramalist.com/90748-our-blues/episodes",
    },
    "TwentyFiveTwentyOne": {
        "wiki": "https://en.wikipedia.org/wiki/Twenty-Five_Twenty-One",
        "mdl":  "https://mydramalist.com/82328-twenty-five-twenty-one/episodes",
    },
    "SecretGarden": {
        "wiki": "https://en.wikipedia.org/wiki/Secret_Garden_(TV_series)",
        "mdl":  "https://mydramalist.com/246-secret-garden/episodes",
    },
    "StrongGirlBongSoon": {
        "wiki": "https://en.wikipedia.org/wiki/Strong_Girl_Bong-soon",
        "mdl":  "https://mydramalist.com/22181-strong-woman-do-bong-soon/episodes",
    },
    "IHearYourVoice": {
        "wiki": "https://en.wikipedia.org/wiki/I_Hear_Your_Voice",
        "mdl":  "https://mydramalist.com/8773-i-hear-your-voice/episodes",
    },
    "Pinocchio": {
        "wiki": "https://en.wikipedia.org/wiki/Pinocchio_(South_Korean_TV_series)",
        "mdl":  "https://mydramalist.com/13021-pinocchio/episodes",
    },
    "WTwoWorldsApart": {
        "wiki": "https://en.wikipedia.org/wiki/W_(TV_series)",
        "mdl":  "https://mydramalist.com/19506-w-two-worlds/episodes",
    },
    "MyIDGangnamBeauty": {
        "wiki": "https://en.wikipedia.org/wiki/My_ID_is_Gangnam_Beauty",
        "mdl":  "https://mydramalist.com/27236-my-id-is-gangnam-beauty/episodes",
    },
}

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}

DELAY_SECONDS = 1.5   # be polite — don't hammer servers


# ── Wikipedia scraper ─────────────────────────────────────────────────────────

def scrape_wikipedia(url, drama_name):
    """
    Parse a Wikipedia episode list page.

    Wikipedia episode tables use <tr class="vevent"> rows with:
      - <td class="summary"> or <td> containing the episode synopsis
    Falls back to looking for any table containing 'Summary' column header.

    Returns
    -------
    list[str]  One synopsis string per episode, in order.
    """
    print(f"  [Wikipedia] Fetching {url}")
    resp = requests.get(url, headers=HEADERS, timeout=15)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    summaries = []

    # Strategy 1: <td class="summary"> — the standard Wikipedia episode format
    cells = soup.select("td.summary")
    if cells:
        for cell in cells:
            text = cell.get_text(separator=" ", strip=True)
            if len(text) > 30:      # skip empty or near-empty cells
                summaries.append(_clean(text))
        if summaries:
            print(f"    Found {len(summaries)} summaries via td.summary")
            return summaries

    # Strategy 2: episode tables with a 'Summary' or 'Plot' column header
    for table in soup.find_all("table", class_=re.compile(r"wikiepisode|wikitable")):
        headers_row = table.find("tr")
        if not headers_row:
            continue
        col_headers = [th.get_text(strip=True).lower()
                       for th in headers_row.find_all(["th", "td"])]
        # find the column index that says 'summary' or 'plot'
        summary_col = None
        for idx, h in enumerate(col_headers):
            if "summary" in h or "plot" in h or "synopsis" in h:
                summary_col = idx
                break
        if summary_col is None:
            continue
        for row in table.find_all("tr")[1:]:
            cols = row.find_all(["td", "th"])
            if len(cols) > summary_col:
                text = cols[summary_col].get_text(separator=" ", strip=True)
                if len(text) > 30:
                    summaries.append(_clean(text))

    if summaries:
        print(f"    Found {len(summaries)} summaries via table column")
    else:
        print(f"    WARNING: No summaries found for {drama_name}")
    return summaries


# ── MDL scraper ───────────────────────────────────────────────────────────────

def scrape_mdl(url, drama_name):
    """
    Parse a MyDramaList episode list page.

    MDL renders episode synopses inside <div class="episode-synopsis"> or
    similar containers. Structure varies by drama; we try multiple selectors.

    Note: MDL may require a logged-in session for full synopses on some dramas.
    If you get short/empty results, log in on your browser, export cookies,
    and pass them via session.cookies.update(your_cookies).

    Returns
    -------
    list[str]  One synopsis string per episode, in order.
    """
    print(f"  [MDL] Fetching {url}")
    session = requests.Session()
    session.headers.update(HEADERS)

    resp = session.get(url, timeout=15)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    summaries = []

    # Strategy 1: episode synopsis divs
    for selector in [
        "div.episode-synopsis",
        "div.episode-content p",
        "div[class*='synopsis']",
        "p.episode-description",
    ]:
        cells = soup.select(selector)
        if cells:
            for cell in cells:
                text = cell.get_text(separator=" ", strip=True)
                if len(text) > 30:
                    summaries.append(_clean(text))
            if summaries:
                print(f"    Found {len(summaries)} summaries via {selector!r}")
                return summaries

    # Strategy 2: look for episode list items with text content
    for item in soup.select("li.episode-item, div.episode-list-item"):
        text = item.get_text(separator=" ", strip=True)
        if len(text) > 50:
            summaries.append(_clean(text))

    if summaries:
        print(f"    Found {len(summaries)} summaries via episode items")
    else:
        print(f"    WARNING: No MDL summaries found for {drama_name} — "
              "may need authentication or the page uses JS rendering")
    return summaries


# ── Helpers ───────────────────────────────────────────────────────────────────

def _clean(text):
    """Normalize whitespace and remove citation markers like [1], [2]."""
    text = re.sub(r"\[\d+\]", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def scrape_drama(name, prefer="wiki"):
    """
    Scrape one drama, trying Wikipedia first (more reliable) then MDL.

    Parameters
    ----------
    name   : str  Key from DRAMA_SOURCES
    prefer : str  'wiki' or 'mdl' — which source to try first

    Returns
    -------
    list[str] | None
    """
    sources = DRAMA_SOURCES.get(name)
    if not sources:
        print(f"  No source configured for {name!r}")
        return None

    order = (["wiki", "mdl"] if prefer == "wiki" else ["mdl", "wiki"])

    for source in order:
        url = sources.get(source)
        if not url:
            continue
        try:
            if source == "wiki":
                summaries = scrape_wikipedia(url, name)
            else:
                summaries = scrape_mdl(url, name)
            if summaries:
                return summaries
        except Exception as e:
            print(f"    {source.upper()} failed: {e}")

    return None


def scrape_all(names=None, prefer="wiki", out_path="summaries.json",
               resume=True, delay=DELAY_SECONDS):
    """
    Scrape all dramas in DRAMA_SOURCES (or a subset).

    Parameters
    ----------
    names    : list[str] | None  Subset of drama names; None = all
    prefer   : str               'wiki' or 'mdl'
    out_path : str               Where to save results
    resume   : bool              Skip dramas already in the output file
    delay    : float             Seconds to wait between requests

    Returns
    -------
    dict  {drama_name: [ep1_text, ep2_text, ...]}
    """
    names = names or list(DRAMA_SOURCES.keys())
    out   = Path(out_path)

    # Load existing results if resuming
    results = {}
    if resume and out.exists():
        with open(out) as f:
            results = json.load(f)
        print(f"Resuming — {len(results)} dramas already scraped")

    for name in names:
        if resume and name in results:
            print(f"Skipping {name} (already scraped)")
            continue

        print(f"\nScraping: {name}")
        summaries = scrape_drama(name, prefer)

        if summaries:
            results[name] = summaries
            print(f"  OK — {len(summaries)} episodes")
        else:
            results[name] = []
            print(f"  FAILED — stored empty list")

        # Save after every drama so progress isn't lost on error
        with open(out, "w") as f:
            json.dump(results, f, indent=2, ensure_ascii=False)

        time.sleep(delay)

    print(f"\nDone. Results saved to {out_path}")
    print(f"Dramas with summaries : "
          f"{sum(1 for v in results.values() if v)} / {len(results)}")
    return results


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Scrape K-drama episode summaries")
    parser.add_argument("--drama",  type=str, default=None,
                        help="Single drama name to scrape (default: all)")
    parser.add_argument("--out",    type=str, default="summaries.json",
                        help="Output JSON path (default: summaries.json)")
    parser.add_argument("--source", type=str, default="wiki",
                        choices=["wiki", "mdl"],
                        help="Preferred source (default: wiki)")
    parser.add_argument("--no-resume", action="store_true",
                        help="Start fresh, ignoring existing output file")
    args = parser.parse_args()

    if args.drama:
        result = scrape_drama(args.drama, prefer=args.source)
        if result:
            print(f"\nGot {len(result)} episodes:")
            for i, ep in enumerate(result, 1):
                print(f"  Ep{i:>2}: {ep[:100]}...")
        else:
            print("No summaries found.")
    else:
        scrape_all(
            prefer=args.source,
            out_path=args.out,
            resume=not args.no_resume,
        )