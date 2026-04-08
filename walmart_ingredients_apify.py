#!/usr/bin/env python3
"""Extract ingredient sections from a Walmart Business product page via Apify.

Workflow:
1) Input product ID.
2) Open Walmart Business search page and find first product URL.
3) Run apify/website-content-crawler on that product URL.
4) Extract text and parse ingredient sections.
5) Output JSON with urlized ingredient strings.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus

from apify_client import ApifyClient


ACTOR_ID = "apify/website-content-crawler"
APIFY_PROXY_GROUPS = ["RESIDENTIAL"]
HARDCODED_PRODUCT_ID = "10324636"
HARDCODED_PRODUCT_URL = (
    "https://business.walmart.com/ip/Equate-One-Daily-Men-s-Multivitamin-"
    "Multimineral-Supplement-Tablets-100-Count/10324636"
)


def step(n: int, message: str) -> None:
    print(f"Step {n}: {message}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Search Walmart Business by product ID, crawl first product page with Apify, "
            "and extract ingredients."
        )
    )
    parser.add_argument("product_id", help="Product ID used in Walmart search query")
    parser.add_argument(
        "--db",  # Reserved for compatibility with other scripts in this repo.
        default=None,
        help="Unused argument. Kept for interface consistency.",
    )
    parser.add_argument(
        "--output",
        default=None,
        help="Optional path to write JSON output file",
    )
    return parser.parse_args()


def read_env_token(env_path: Path) -> str | None:
    if not env_path.exists():
        return None
    for raw_line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if key.strip() == "APIFY_TOKEN":
            value = value.strip().strip('"').strip("'")
            return value or None
    return None


def resolve_apify_token() -> str:
    token = os.getenv("APIFY_TOKEN")
    if token:
        return token

    env_token = read_env_token(Path(".env"))
    if env_token:
        return env_token

    raise RuntimeError("APIFY_TOKEN not found in environment or .env file")


def search_url_for_product_id(product_id: str) -> str:
    return f"https://business.walmart.com/search?q={quote_plus(product_id)}"


def crawl_url_with_apify(
    client: ApifyClient,
    url: str,
    *,
    save_html: bool = False,
) -> list[dict[str, Any]]:
    actor_input = build_actor_input(url)
    actor_input["saveHtml"] = save_html
    print(f"  [DEBUG] Proxy groups: {APIFY_PROXY_GROUPS}")

    run_result = client.actor(ACTOR_ID).call(run_input=actor_input)
    if run_result is None:
        raise RuntimeError(f"Apify actor run failed for URL: {url}")

    dataset_id = run_result.get("defaultDatasetId")
    if not dataset_id:
        raise RuntimeError("Apify run did not return defaultDatasetId")

    print(f"  [DEBUG] Dataset ID: {dataset_id}")
    items = list_items_from_dataset(client, dataset_id)
    print(f"  [DEBUG] Dataset items: {len(items)}")
    if items:
        sample_keys = sorted(items[0].keys())
        print(f"  [DEBUG] First item keys: {sample_keys}")
    return items


def is_walmart_block_page(text: str) -> bool:
    lowered = text.lower()
    return (
        "robot or human" in lowered
        or "activate and hold the button" in lowered
        or "/blocked?url=" in lowered
    )


def fallback_product_url_candidates(product_id: str) -> list[str]:
    return [
        f"https://business.walmart.com/ip/{product_id}",
        f"https://www.walmart.com/ip/{product_id}",
    ]


def resolve_product_url_from_candidates(
    client: ApifyClient, product_id: str
) -> str | None:
    candidates = fallback_product_url_candidates(product_id)
    for candidate in candidates:
        print(f"  [DEBUG] Fallback try: {candidate}")
        items = crawl_url_with_apify(client, candidate, save_html=False)
        if not items:
            continue

        final_url = str(items[0].get("url") or "").strip()
        page_text = extract_page_text(items)
        if not final_url:
            continue
        if is_walmart_block_page(page_text) or "/blocked?url=" in final_url:
            print(f"  [DEBUG] Fallback blocked URL: {final_url}")
            continue
        if "/ip/" in final_url:
            print(f"  [DEBUG] Fallback resolved product URL: {final_url}")
            return final_url

    return None


def pick_first_product_link(search_html: str) -> str:
    normalized = html.unescape(search_html.replace("\\/", "/"))
    candidates: list[str] = []

    html_href_pattern = re.compile(
        r"href\s*=\s*[\"\'](https://business\.walmart\.com/ip/[^\"\']+|/ip/[^\"\']+)[\"\']",
        re.IGNORECASE,
    )
    markdown_link_pattern = re.compile(
        r"\((https://business\.walmart\.com/ip/[^)\s]+|/ip/[^)\s]+)\)",
        re.IGNORECASE,
    )
    absolute_pattern = re.compile(
        r"https://business\.walmart\.com/ip/[^\"'<>\s)]+", re.IGNORECASE
    )
    relative_pattern = re.compile(r"/ip/[^\"'<>\s)]+", re.IGNORECASE)

    for pattern in [
        html_href_pattern,
        markdown_link_pattern,
        absolute_pattern,
        relative_pattern,
    ]:
        for match in pattern.finditer(normalized):
            value = match.group(1) if match.lastindex else match.group(0)
            if value.startswith("/ip/"):
                value = f"https://business.walmart.com{value}"
            candidates.append(value.replace("'", ""))

    deduped: list[str] = []
    seen: set[str] = set()
    for candidate in candidates:
        cleaned = candidate.split("#", 1)[0]
        if cleaned not in seen:
            seen.add(cleaned)
            deduped.append(cleaned)

    if not deduped:
        raise RuntimeError("Could not find a product link on Walmart search page")

    return deduped[0]


def first_heading_after(text: str, heading: str, start: int = 0) -> int:
    heading_patterns = {
        "Inactive Ingredients": r"\bInactive\s+Ingredients\b",
        "Ingredients": r"(?<!Inactive\s)(?<!Active\s)\bIngredients\b",
        "Active Ingredients": r"\bActive\s+Ingredients\b",
    }
    pattern = heading_patterns.get(heading, re.escape(heading))
    match = re.search(pattern, text[start:], re.IGNORECASE)
    if not match:
        return -1
    return start + match.start()


def extract_section_between(
    text: str,
    heading: str,
    stop_markers: list[str],
    *,
    start: int = 0,
) -> str:
    heading_index = first_heading_after(text, heading, start)
    if heading_index == -1:
        return ""

    section_start = heading_index + len(heading)
    section_end = len(text)
    for marker in stop_markers:
        marker_index = first_heading_after(text, marker, section_start)
        if marker_index != -1 and marker_index < section_end:
            section_end = marker_index

    return text[section_start:section_end].strip()


def slice_section_from_heading(
    text: str,
    heading_index: int,
    heading_text: str,
    stop_markers: list[str],
) -> str:
    if heading_index == -1:
        return ""

    section_start = heading_index + len(heading_text)
    section_end = len(text)
    for marker in stop_markers:
        marker_index = first_heading_after(text, marker, section_start)
        if marker_index != -1 and marker_index < section_end:
            section_end = marker_index

    return text[section_start:section_end].strip()


def build_actor_input(product_url: str) -> dict[str, Any]:
    return {
        "aggressivePrune": True,
        "blockMedia": True,
        "clickElementsCssSelector": '[aria-expanded="false"]',
        "clientSideMinChangePercentage": 15,
        "crawlerType": "playwright:adaptive",
        "debugLog": False,
        "debugMode": False,
        "dynamicContentWaitSecs": 2,
        "expandIframes": True,
        "ignoreCanonicalUrl": False,
        "ignoreHttpsErrors": False,
        "keepUrlFragments": False,
        "maxCrawlDepth": 0,
        "maxCrawlPages": 1,
        "proxyConfiguration": {
            "useApifyProxy": True,
            "apifyProxyGroups": APIFY_PROXY_GROUPS,
        },
        "readableTextCharThreshold": 100,
        "removeCookieWarnings": True,
        "removeElementsCssSelector": (
            "nav, footer, script, style, noscript, svg, img[src^='data:'],\n"
            '[role="alert"],\n'
            '[role="banner"],\n'
            '[role="dialog"],\n'
            '[role="alertdialog"],\n'
            '[role="region"][aria-label*="skip" i],\n'
            '[aria-modal="true"]'
        ),
        "renderingTypeDetectionPercentage": 10,
        "respectRobotsTxtFile": False,
        "reuseStoredDetectionResults": False,
        "saveFiles": False,
        "saveHtml": False,
        "saveHtmlAsFile": False,
        "saveMarkdown": True,
        "saveScreenshots": False,
        "signHttpRequests": False,
        "startUrls": [{"url": product_url}],
        "storeSkippedUrls": False,
        "useLlmsTxt": False,
        "useSitemaps": False,
    }


def normalize_section_text(section_text: str) -> str:
    cleaned = html.unescape(section_text.replace("\\/", "/"))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def split_comma_items(section_text: str) -> list[str]:
    cleaned = normalize_section_text(section_text)
    cleaned = re.sub(r"(?i)\.?\s*contains\s+2%\s+or\s+less\s+of\s+", ", ", cleaned)
    cleaned = re.sub(r"\s*\.\s*", ", ", cleaned, count=1)

    results: list[str] = []
    seen: set[str] = set()
    for part in cleaned.split(","):
        item = re.sub(r"\s+", " ", part).strip(" .:-\t\r\n")
        if not item:
            continue
        lowered = item.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        results.append(item)
    return results


def extract_ingredient_lists(full_text: str) -> dict[str, list[str]]:
    inactive_heading_index = first_heading_after(full_text, "Inactive Ingredients")
    ingredients_heading_index = first_heading_after(
        full_text,
        "Ingredients",
        (
            inactive_heading_index + len("Inactive Ingredients")
            if inactive_heading_index != -1
            else 0
        ),
    )
    active_ingredients_heading_index = first_heading_after(
        full_text,
        "Active Ingredients",
        (
            ingredients_heading_index + len("Ingredients")
            if ingredients_heading_index != -1
            else 0
        ),
    )

    ingredients_section = slice_section_from_heading(
        full_text,
        ingredients_heading_index,
        "Ingredients",
        [
            "Active Ingredients",
            "Active Ingredient Name",
            "Similar items you might like",
        ],
    )
    active_ingredients_section = slice_section_from_heading(
        full_text,
        active_ingredients_heading_index,
        "Active Ingredients",
        ["Active Ingredient Name", "Similar items you might like"],
    )

    ingredient_items = split_comma_items(ingredients_section)

    return {
        "inactive_ingredients": ingredient_items,
        "ingredients": ingredient_items,
        "active_ingredients": split_comma_items(active_ingredients_section),
    }


def list_items_from_dataset(
    client: ApifyClient, dataset_id: str
) -> list[dict[str, Any]]:
    result = client.dataset(dataset_id).list_items()

    if isinstance(result, dict):
        items = result.get("items", [])
    else:
        items = getattr(result, "items", [])

    return [item for item in items if isinstance(item, dict)]


def flatten_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "\n".join(flatten_text(v) for v in value)
    if isinstance(value, dict):
        parts = []
        for v in value.values():
            text = flatten_text(v)
            if text:
                parts.append(text)
        return "\n".join(parts)
    return str(value)


def extract_page_text(items: list[dict[str, Any]]) -> str:
    if not items:
        return ""

    preferred_keys = [
        "markdown",
        "text",
        "readableText",
        "content",
        "body",
        "html",
    ]

    chunks: list[str] = []
    for item in items:
        found = False
        for key in preferred_keys:
            if key in item and item[key]:
                chunks.append(flatten_text(item[key]))
                found = True
                break
        if not found:
            chunks.append(flatten_text(item))

    return "\n".join(chunk for chunk in chunks if chunk).strip()


def extract_page_html(items: list[dict[str, Any]]) -> str:
    if not items:
        return ""

    for item in items:
        html_value = item.get("html")
        if html_value:
            return flatten_text(html_value).strip()

    return ""


def find_heading_positions(text: str) -> list[tuple[int, str]]:
    patterns = {
        "inactive_ingredients": re.compile(r"Inactive\s+Ingredients", re.IGNORECASE),
        "ingredients": re.compile(
            r"(?<!Inactive\s)(?<!Active\s)Ingredients", re.IGNORECASE
        ),
        "active_ingredients": re.compile(r"Active\s+Ingredients", re.IGNORECASE),
    }

    positions: list[tuple[int, str]] = []
    for key, pattern in patterns.items():
        for match in pattern.finditer(text):
            positions.append((match.start(), key))

    positions.sort(key=lambda x: x[0])
    return positions


def split_ingredients(raw_section: str) -> list[str]:
    if not raw_section:
        return []

    text = raw_section.strip()
    text = re.sub(r"(?i)^contains\s+\d+%\s+or\s+less\s+of\s*", "", text)
    text = text.replace("\n", " ")

    candidates = re.split(r"[,;]", text)
    results: list[str] = []
    seen: set[str] = set()
    for c in candidates:
        item = re.sub(r"\s+", " ", c).strip(" .:-\t\r\n")
        if not item:
            continue
        lowered = item.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        results.append(item)
    return results


def urlize(value: str) -> str:
    ascii_value = (
        unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    )
    cleaned = ascii_value.lower().replace("&", " and ")
    cleaned = re.sub(r"[^a-z0-9]+", "-", cleaned)
    cleaned = re.sub(r"-+", "-", cleaned).strip("-")
    return cleaned


def run(product_id: str, output_path: str | None = None) -> dict[str, Any]:
    token = resolve_apify_token()
    client = ApifyClient(token)

    search_url = search_url_for_product_id(product_id)
    if product_id == HARDCODED_PRODUCT_ID:
        product_url = HARDCODED_PRODUCT_URL
        print(f"  [DEBUG] Using hardcoded Walmart product URL: {product_url}")
        crawl_url = product_url.split("?", 1)[0]
        print(f"  [DEBUG] Crawling canonical URL: {crawl_url}")
    else:
        step(1, f"Build Walmart search URL for product ID: {product_id}")
        print(f"  Search URL: {search_url}")

        step(
            2,
            "Run apify/website-content-crawler on search page and find first product link",
        )
        search_items = crawl_url_with_apify(client, search_url, save_html=True)
        search_html = extract_page_html(search_items)
        if not search_html:
            raise RuntimeError("No HTML extracted from Walmart search page crawl")
        print(f"  [DEBUG] Search HTML length: {len(search_html)}")
        print(f"  [DEBUG] First 500 chars: {search_html[:500]}")

        try:
            product_url = pick_first_product_link(search_html)
        except RuntimeError as exc:
            print(f"  [DEBUG] Search link extraction failed: {exc}")
            if is_walmart_block_page(search_html):
                print(
                    "  [DEBUG] Search page appears blocked; trying direct product URL fallback"
                )
                resolved = resolve_product_url_from_candidates(client, product_id)
                if resolved:
                    product_url = resolved
                else:
                    raise RuntimeError(
                        "Could not resolve product URL: search page blocked and fallback URLs failed"
                    ) from exc
            else:
                raise
        crawl_url = product_url

    step(3, "Run apify/website-content-crawler on product URL")
    items = crawl_url_with_apify(client, crawl_url, save_html=False)

    step(4, "Load crawler output and assemble extracted text")
    full_text = extract_page_text(items)
    if not full_text:
        raise RuntimeError("No text extracted from crawler output")
    print(f"  Extracted text length: {len(full_text)}")

    step(5, "Parse ingredient sections and urlize each ingredient")
    sections = extract_ingredient_lists(full_text)

    output = {
        "product_id": product_id,
        "search_url": search_url,
        "product_url": product_url,
        "ingredients": {
            "inactive_ingredients": [
                urlize(x) for x in sections["inactive_ingredients"]
            ],
            "ingredients": [urlize(x) for x in sections["ingredients"]],
            "active_ingredients": [urlize(x) for x in sections["active_ingredients"]],
        },
    }

    if output_path:
        Path(output_path).write_text(json.dumps(output, indent=2), encoding="utf-8")
        print(f"  Saved output JSON to: {output_path}")

    step(6, "Done")
    return output


def main() -> int:
    args = parse_args()
    try:
        result = run(args.product_id, args.output)
        print(json.dumps(result, indent=2))
        return 0
    except Exception as exc:
        print(f"Error: {exc}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
