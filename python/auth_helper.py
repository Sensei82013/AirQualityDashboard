#!/usr/bin/env python3
"""
Amazon cookie extractor for the Air Quality Dashboard.
No extra packages required — uses Python stdlib only.

  py auth_helper.py          (Windows)
  python3 auth_helper.py     (Mac / Linux)
"""

import json
import sys
import webbrowser


AMAZON_DOMAINS = {
    "1": ("amazon.com",     "US"),
    "2": ("amazon.co.uk",  "UK"),
    "3": ("amazon.ca",     "Canada"),
    "4": ("amazon.com.au", "Australia"),
    "5": ("amazon.de",     "Germany"),
}

DEVTOOLS_STEPS = """
─────────────────────────────────────────────────────────────────
HOW TO COPY YOUR AMAZON COOKIES FROM CHROME / EDGE
─────────────────────────────────────────────────────────────────
 1. Make sure you are LOGGED IN to Amazon in the browser window
    that just opened.  If you were redirected to a login page,
    log in normally (MFA, etc.) and wait for the page to load.

 2. Press  F12  to open DevTools.

 3. Click the  Network  tab at the top of DevTools.

 4. Press  F5  (or Ctrl+R) to refresh the page.

 5. In the list of network requests that appears, click the very
    FIRST entry (usually "alexa.amazon.com" or "www.amazon.com").

 6. On the right side, click the  Headers  tab.

 7. Scroll down to the  Request Headers  section.

 8. Find the row that starts with  cookie:

 9. RIGHT-CLICK on that row → choose  Copy value
    (the value is a long string like:  name=abc; name2=xyz; ...)

10. Come back to this window and paste it below.
─────────────────────────────────────────────────────────────────
"""


def main():
    print("=== Amazon Cookie Extractor — Air Quality Dashboard ===\n")

    print("Which Amazon store is the device registered to?")
    for k, (_, label) in AMAZON_DOMAINS.items():
        print(f"  {k}. {label}")
    choice = input("Choice [1]: ").strip() or "1"
    amazon_url, _ = AMAZON_DOMAINS.get(choice, AMAZON_DOMAINS["1"])

    label = input("\nFriendly label for this account (e.g. 'My Home'): ").strip()
    if not label:
        label = "My Home"

    alexa_url = f"https://alexa.{amazon_url}"
    print(f"\nOpening {alexa_url} in your browser…")
    webbrowser.open(alexa_url)

    print(DEVTOOLS_STEPS)

    cookie_string = input("Paste the cookie string here and press Enter:\n> ").strip()

    # Basic validation
    if not cookie_string or "=" not in cookie_string:
        print("\n[!] That doesn't look like a valid cookie string (expected name=value pairs).")
        print("    Make sure you right-clicked the 'cookie:' row and chose 'Copy value'.")
        sys.exit(1)

    # Strip leading "cookie: " if user accidentally copied the header name too
    if cookie_string.lower().startswith("cookie:"):
        cookie_string = cookie_string[len("cookie:"):].strip()

    # Parse into dict for JSON output
    pairs: dict[str, str] = {}
    for part in cookie_string.split(";"):
        part = part.strip()
        if "=" in part:
            k, _, v = part.partition("=")
            pairs[k.strip()] = v.strip()

    if len(pairs) < 3:
        print(f"\n[!] Only {len(pairs)} cookie(s) found — expected many more.")
        print("    Make sure you copied the full 'cookie:' request header value.")
        sys.exit(1)

    print(f"\n✓ {len(pairs)} cookies extracted.")

    with open("alexa_cookies.txt", "w", encoding="utf-8") as f:
        f.write(cookie_string)

    with open("alexa_cookies.json", "w", encoding="utf-8") as f:
        json.dump({"label": label, "url": amazon_url, "cookies": pairs}, f, indent=2)

    print("\n" + "=" * 62)
    print("NEXT STEPS — paste this into the Google Apps Script console:")
    print("=" * 62)
    print()
    print(f'setupAccount("{label}", "<paste alexa_cookies.txt contents here>")')
    print()
    print("(Full cookie string also saved to  alexa_cookies.txt)")
    print("=" * 62)


if __name__ == "__main__":
    main()
