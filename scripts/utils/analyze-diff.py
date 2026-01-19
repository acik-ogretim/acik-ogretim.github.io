import subprocess
import re
from collections import Counter

def analyze_git_diff_summary():
    """
    Analyzes the current git diff and prints a summary of what types of changes were made.
    """
    try:
        # Get diff with 0 context lines to focus only on changes
        diff_output = subprocess.check_output(['git', 'diff', '-U0', '--no-color']).decode('utf-8', errors='ignore')
    except subprocess.CalledProcessError:
        print("Git diff komutu başarısız oldu.")
        return

    if not diff_output:
        print("Hiçbir değişiklik saptanmadı.")
        return

    # Patterns to look for
    patterns = {
        "HTML Tag Temizliği (class/style/data silinmesi)": re.compile(r'class="|style="|data-start=|data-end='),
        "Çift <br/> Birleştirme": re.compile(r'<br\s*\/?>\s*<br\s*\/?>'),
        "Gereksiz <p> veya <span> Silinmesi (Unwrap)": re.compile(r'<\/?p>|<\/?span>'),
        "Tire/Eksi İşareti Normalizasyonu (–, − -> -)": re.compile(r'[\u2010-\u2015\u2212]'),
        "Boş Liste/Paragraf Silinmesi (<ul></ul>, <p></p>)": re.compile(r'<ul>\s*<\/ul>|<p>\s*<\/p>|<li>\s*<\/li>'),
        "Smart Quote Normalizasyonu (“ ” ‘ ’)": re.compile(r'[\u201C\u201D\u2018\u2019]'),
        "Tablo/Liste Standardizasyonu (colspan/rowspan)": re.compile(r'colspan="|rowspan="'),
        "MathML / Header Kurtarma (Technical Mode Fix)": re.compile(r'<math|<h[1-4]')
    }

    stats = Counter()
    total_hunks = 0

    # Split by hunk
    hunks = re.split(r'^@@', diff_output, flags=re.MULTILINE)[1:]

    print("=== GIT DIFF ANALİZ RAPORU ===\n")
    print(f"Toplam incelenen değişim bloku (hunk): {len(hunks)}\n")

    for hunk in hunks:
        total_hunks += 1
        matched = False
        for name, pattern in patterns.items():
            if pattern.search(hunk):
                stats[name] += 1
                matched = True

        if not matched:
            stats["Diğer yapısal/metinsel değişimler"] += 1

    # Sort results by frequency
    for name, count in stats.most_common():
        percentage = (count / len(hunks)) * 100
        print(f"[{count:4d}] ({percentage:5.1f}%) - {name}")

    print("\n" + "="*30)
    print("Örnek Değişim Özetleri:")
    # Show first 3 hunks as variety examples
    example_count = 0
    for hunk in hunks:
        if example_count >= 5: break
        lines = hunk.splitlines()
        if len(lines) < 3: continue

        # Look for the actual change lines
        removed = [l for l in lines if l.startswith('-') and not l.startswith('---')]
        added = [l for l in lines if l.startswith('+') and not l.startswith('+++')]

        if removed and added:
            example_count += 1
            print(f"\nÖrnek {example_count}:")
            # Truncate long lines for display
            rem_text = removed[0][1:]
            add_text = added[0][1:]
            print(f"  [-] {rem_text[:120]}..." if len(rem_text) > 120 else f"  [-] {rem_text}")
            print(f"  [+] {add_text[:120]}..." if len(add_text) > 120 else f"  [+] {add_text}")

if __name__ == "__main__":
    analyze_git_diff_summary()
