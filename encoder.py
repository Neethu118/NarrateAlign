"""
encoder.py — LLM-based episode → narrative token classifier

Takes episode summaries (from scraper.py) and classifies each one
into a single plot-beat token using the Claude API.

Usage
-----
    # Encode all dramas in a summaries file
    python encoder.py --input summaries.json --out encoded.json

    # Encode a single episode from stdin
    python encoder.py --episode "Ji-ho misunderstands Ryang-ha's intentions..."

    # Dry-run: show prompts without calling the API
    python encoder.py --input summaries.json --dry-run

Output
------
    encoded.json  {drama_name: "MMCFSBR..."}  — raw token sequences
    These feed directly into core.py's normalize() and run_pipeline().
"""

import json
import time
import argparse
import re
from pathlib import Path

import anthropic


# ── Token definitions (fed verbatim into the prompt) ─────────────────────────

TOKEN_DEFINITIONS = """
M — Misunderstanding
    The leads misread each other's intentions, a lie is maintained,
    or external forces keep them apart through confusion or false assumptions.
    Examples: overhearing out of context, mistaken identity persisting,
    jealousy from incomplete information.

C — Confession / Romantic milestone
    A genuine emotional declaration, first kiss, couple becoming official,
    a heartfelt apology that is accepted, or a clear step forward
    in the romantic relationship.

B — Breakup / Separation
    The leads separate — whether by choice, noble idiocy, external force,
    or circumstances. Includes cold-shoulder periods where the relationship
    is clearly paused or broken.

R — Reunion
    The leads come back together after a separation, reconcile after a
    falling out, or reconnect after time apart. The emotional focus is
    on recovery of the relationship.

F — Family / Social conflict
    The main obstacle this episode is family disapproval, class difference,
    social pressure, workplace hierarchy, or a rival faction. The conflict
    is external and societal rather than between the leads.

S — Second lead / Rival exits or steps aside
    A secondary love interest makes a meaningful move: confesses, is
    rejected, decides to give up, or explicitly removes themselves from
    the romantic competition.

T — Twist / Secret revealed
    A major plot revelation reframes the story: hidden identity exposed,
    shocking backstory uncovered, a conspiracy revealed, or an event
    that fundamentally changes what the audience understands.

E — Filler / Setup
    The episode primarily establishes context, develops side characters,
    advances a non-romantic subplot, or sets up future episodes without
    a dominant beat from the above categories.
"""

# ── System prompt ─────────────────────────────────────────────────────────────

SYSTEM_PROMPT = f"""You are a narrative analyst specializing in Korean television dramas.
Your task is to classify the dominant plot beat of a single drama episode
using a controlled vocabulary of exactly 8 tokens.

TOKEN DEFINITIONS
{TOKEN_DEFINITIONS}

CLASSIFICATION RULES
1. Choose the ONE token that best represents the single most dominant
   narrative event of the episode — the beat that will be most memorable
   or consequential for the story arc.
2. Every episode gets exactly one token. Never output two tokens.
3. If two beats seem equally present, prefer the one that drives the
   ROMANTIC main plot over subplots.
4. If truly nothing fits, use E (Filler/Setup).
5. Respond with ONLY the single capital letter. No explanation, no
   punctuation, no surrounding text.

EXAMPLES
Episode summary: "Ri Jung-hyeok discovers Yoon Se-ri hiding in his house
and must decide whether to report her. Se-ri overhears him calling her
a burden and feels hurt, not knowing he is protecting her."
Classification: M

Episode summary: "Jung-hyeok finally tells Se-ri he loves her at the
train station. They kiss for the first time as snow falls."
Classification: C

Episode summary: "Se-ri's mother reveals she has been orchestrating
Se-ri's business failures to push her out of the company. The board
votes to remove Se-ri as CEO."
Classification: F"""


# ── Core classifier ───────────────────────────────────────────────────────────

def classify_episode(summary, client, model="claude-haiku-4-5-20251001",
                     retries=3, delay=1.0):
    """
    Classify a single episode summary into one narrative token.

    Parameters
    ----------
    summary  : str             Episode synopsis text
    client   : anthropic.Anthropic
    model    : str             Which Claude model to use
                               (Haiku is fast and cheap for classification)
    retries  : int             Number of retry attempts on API error
    delay    : float           Seconds between retries

    Returns
    -------
    str  Single uppercase token character, or '?' on failure
    """
    valid_tokens = set("MCBRFSTE")

    for attempt in range(retries):
        try:
            response = client.messages.create(
                model=model,
                max_tokens=5,           # we only need 1 character
                system=SYSTEM_PROMPT,
                messages=[
                    {
                        "role": "user",
                        "content": f"Episode summary:\n{summary.strip()}"
                    }
                ],
            )
            raw = response.content[0].text.strip().upper()

            # Extract first valid token character from response
            for char in raw:
                if char in valid_tokens:
                    return char

            # If response was unexpected, try to map it
            print(f"    Unexpected response {raw!r} — defaulting to E")
            return "E"

        except anthropic.RateLimitError:
            wait = delay * (2 ** attempt)
            print(f"    Rate limit hit, waiting {wait:.0f}s...")
            time.sleep(wait)

        except anthropic.APIError as e:
            print(f"    API error (attempt {attempt+1}/{retries}): {e}")
            time.sleep(delay)

    print(f"    All retries exhausted — returning '?'")
    return "?"


def classify_drama(name, episodes, client, delay=0.3, dry_run=False):
    """
    Classify all episodes of one drama into a token sequence.

    Parameters
    ----------
    name     : str         Drama name (for logging)
    episodes : list[str]   One text string per episode
    client   : anthropic.Anthropic
    delay    : float       Seconds between API calls (rate limit courtesy)
    dry_run  : bool        If True, print prompts without calling API

    Returns
    -------
    str  Raw token sequence e.g. "MMMCFSBRTMMC"
    """
    sequence = []
    n = len(episodes)
    print(f"  Encoding {n} episodes...")

    for i, summary in enumerate(episodes, 1):
        if not summary or len(summary.strip()) < 10:
            print(f"    Ep{i:>2}: (empty summary) → E")
            sequence.append("E")
            continue

        if dry_run:
            # Show truncated summary and what we'd send
            print(f"    Ep{i:>2}: {summary[:80]}... → [DRY RUN]")
            sequence.append("?")
            continue

        token = classify_episode(summary, client)
        print(f"    Ep{i:>2}/{n}: {summary[:60]}... → {token}")
        sequence.append(token)

        if i < n:
            time.sleep(delay)

    return "".join(sequence)


def encode_all(summaries, client, out_path="encoded.json",
               resume=True, delay=0.3, dry_run=False):
    """
    Encode all dramas in a summaries dict.

    Parameters
    ----------
    summaries : dict   {drama_name: [ep1_text, ep2_text, ...]}
    client    : anthropic.Anthropic
    out_path  : str    Where to save encoded sequences
    resume    : bool   Skip dramas already in output file
    delay     : float  Seconds between API calls
    dry_run   : bool   Print without calling API

    Returns
    -------
    dict  {drama_name: raw_token_sequence}
    """
    out = Path(out_path)
    encoded = {}
    if resume and out.exists():
        with open(out) as f:
            encoded = json.load(f)
        print(f"Resuming — {len(encoded)} dramas already encoded\n")

    for name, episodes in summaries.items():
        if resume and name in encoded:
            print(f"Skipping {name} (already encoded: {encoded[name]!r})")
            continue

        if not episodes:
            print(f"Skipping {name} — no episode summaries")
            encoded[name] = ""
            continue

        print(f"\nEncoding: {name}  ({len(episodes)} episodes)")
        seq = classify_drama(name, episodes, client, delay, dry_run)
        encoded[name] = seq
        print(f"  Sequence: {seq}")

        # Save after every drama
        with open(out, "w") as f:
            json.dump(encoded, f, indent=2, ensure_ascii=False)

    print(f"\nDone. Sequences saved to {out_path}")
    return encoded


# ── Cost estimator ────────────────────────────────────────────────────────────

def estimate_cost(summaries, avg_summary_tokens=120, model="claude-haiku-4-5-20251001"):
    """
    Rough cost estimate before running encoding.

    Haiku pricing (as of 2025):
      Input:  $0.80 / 1M tokens
      Output: $4.00 / 1M tokens

    Parameters
    ----------
    summaries            : dict    {drama: [ep_texts]}
    avg_summary_tokens   : int     Average tokens per episode summary
    """
    system_tokens  = len(SYSTEM_PROMPT.split()) * 1.3   # rough word→token
    total_episodes = sum(len(eps) for eps in summaries.values())
    input_tokens   = total_episodes * (system_tokens + avg_summary_tokens)
    output_tokens  = total_episodes * 1   # 1 token output per episode

    cost_input  = (input_tokens  / 1_000_000) * 0.80
    cost_output = (output_tokens / 1_000_000) * 4.00
    total_cost  = cost_input + cost_output

    print(f"\nCost estimate ({model})")
    print(f"  Total episodes    : {total_episodes}")
    print(f"  Input tokens est  : {input_tokens:,.0f}  (${cost_input:.4f})")
    print(f"  Output tokens est : {output_tokens:,.0f}  (${cost_output:.6f})")
    print(f"  Total est. cost   : ${total_cost:.4f}")
    print(f"  (20 dramas × ~16 eps ≈ $0.01–0.05 total)")


# ── Batch prompt builder (for manual inspection) ──────────────────────────────

def build_batch_prompt(drama_name, episodes):
    """
    Build a single multi-episode prompt for manual review or batch APIs.
    Useful for auditing what the classifier sees.
    """
    lines = [f"Drama: {drama_name}", ""]
    for i, ep in enumerate(episodes, 1):
        lines.append(f"Episode {i}: {ep[:200]}")
    lines += ["", "Classify each episode with one token (M/C/B/R/F/S/T/E):"]
    return "\n".join(lines)


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="LLM-based episode encoder")
    parser.add_argument("--input",   type=str, default="summaries.json",
                        help="Summaries JSON from scraper.py")
    parser.add_argument("--out",     type=str, default="encoded.json",
                        help="Output path for encoded sequences")
    parser.add_argument("--episode", type=str, default=None,
                        help="Classify a single episode summary (stdin mode)")
    parser.add_argument("--drama",   type=str, default=None,
                        help="Encode only this drama from the input file")
    parser.add_argument("--dry-run", action="store_true",
                        help="Print prompts without calling the API")
    parser.add_argument("--estimate", action="store_true",
                        help="Show cost estimate and exit")
    parser.add_argument("--no-resume", action="store_true",
                        help="Re-encode everything from scratch")
    args = parser.parse_args()

    client = anthropic.Anthropic()   # reads ANTHROPIC_API_KEY from env

    # Single episode mode
    if args.episode:
        token = classify_episode(args.episode, client)
        print(f"Token: {token}")
        exit(0)

    # Load summaries
    with open(args.input) as f:
        summaries = json.load(f)

    if args.drama:
        summaries = {args.drama: summaries[args.drama]}

    if args.estimate:
        estimate_cost(summaries)
        exit(0)

    encode_all(
        summaries,
        client,
        out_path=args.out,
        resume=not args.no_resume,
        dry_run=args.dry_run,
    )