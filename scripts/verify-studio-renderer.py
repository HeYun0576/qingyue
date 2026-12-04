#!/usr/bin/env python3
"""Drive a fixed set of local Studio renderer checks against a single build."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
from time import monotonic

SCRIPTS = Path(__file__).resolve().parent
CHAT = 'test-studio-ai-chat.py'
WIDE, NARROW = 1320, 760
CORE = (
    ('simulated-rich-meeting-wide', CHAT, WIDE, '--simulated-rich-meeting'),
    ('simulated-rich-meeting-narrow', CHAT, NARROW, '--simulated-rich-meeting'),
    ('plain-chat-multiturn-wide', CHAT, WIDE, '--plain-chat-multiturn'),
    ('plain-chat-multiturn-narrow', CHAT, NARROW, '--plain-chat-multiturn'),
    ('chat-edit-export', CHAT, WIDE, '--chat-edit-export'),
    ('chat-export-cloud-profile', CHAT, NARROW, '--chat-local-export', '--export-configured'),
    ('chat-local-check', CHAT, WIDE, '--chat-local-check'),
    ('studio-real-loopback-model-flow', 'test-studio-loopback.py', 885),
    ('publication-invalid-mermaid', CHAT, NARROW, '--mermaid-preflight'),
    ('publication-file-output', CHAT, NARROW, '--page-export'),
    ('late-publisher-load-stays-closed-after-tab-switch', CHAT, WIDE, '--delayed-publisher-tab-return'),
    ('ordinary-export-does-not-resume-after-tab-switch', CHAT, NARROW, '--export-tab-roundtrip'),
    ('save-as-does-not-resume-after-tab-switch', CHAT, NARROW, '--save-as-tab-roundtrip'),
    ('ordinary-export-rejects-mislabeled-file', CHAT, NARROW, '--ordinary-export-format-extension'),
    ('tabs-do-not-mix', CHAT, NARROW, '--ai-tab-isolation'),
    ('tabs-restore-own-flow-or-page-mode', CHAT, WIDE, '--isolated-tab-authoring-modes'),
    ('session-restores-tab-authoring-modes', CHAT, NARROW, '--session-restores-tab-authoring'),
    ('undo-ai-in-one-tab-keeps-manually-saved-other-tab', CHAT, WIDE, '--ai-undo-other-tab-keeps-draft'),
    ('ai-unsent-draft-isolation', CHAT, NARROW, '--ai-draft-isolation'),
    ('ai-panel-cancel-and-keep-draft', CHAT, NARROW, '--ai-panel-cancel'),
    ('tab-reading-position-after-chart-load', CHAT, NARROW, '--tab-reading-scroll'),
    ('side-card-keeps-reading-position', CHAT, NARROW, '--side-card-reading-scroll'),
    ('side-card-keeps-authoring-position', CHAT, NARROW, '--side-card-authoring-scroll'),
    ('side-card-keeps-page-position', CHAT, NARROW, '--side-card-page-scroll'),
    ('outside-save-conflict', CHAT, NARROW, '--file-conflict'),
    ('disk-baseline-provenance', CHAT, NARROW, '--file-compare'),
    ('closing-file-compare-cancels-late-result', CHAT, NARROW, '--deferred-file-compare'),
    ('embedded-image-budget', CHAT, NARROW, '--document-image-budget'),
    ('markdown-copy-omits-unused-assets', CHAT, NARROW, '--markdown-copy-omits-unused-assets'),
    ('table-chart-without-model', CHAT, NARROW, '--manual-table-chart', '--table-chart-continuation'),
    ('file-import-correction-cancel-and-offline-fonts', 'test-studio-import-flow.py', 900),
    ('quick-chart-import-rejection-and-recovery', 'test-studio-quick-charts.py', 900),
    ('csv-xlsx-chart-inside-document-wide', 'test-studio-quick-charts.py', WIDE, '--csv-xlsx-document-roundtrip'),
    ('csv-xlsx-chart-inside-document-narrow', 'test-studio-quick-charts.py', NARROW, '--csv-xlsx-document-roundtrip'),
    ('manual-block-workflow', CHAT, WIDE, '--manual-workflow', '--marked-workflow'),
    ('manual-block-copy-trash-resize', CHAT, WIDE, '--manual-workflow'),
    ('report-template-table-to-chart-wide', CHAT, WIDE, '--report-template-chart-workflow'),
    ('report-template-table-to-chart-narrow', CHAT, 580, '--report-template-chart-workflow'),
    ('system-images-drop-to-document-anchor-wide', CHAT, WIDE, '--os-image-drop'),
    ('system-images-drop-to-document-anchor-narrow', CHAT, 580, '--os-image-drop'),
    ('system-drop-does-not-resume-after-tab-switch', CHAT, WIDE, '--os-image-drop-tab-roundtrip'),
    ('toolbar-image-respects-document-anchor', CHAT, WIDE, '--toolbar-image-uses-writing-anchor'),
    ('clipboard-images-respect-document-anchor-wide', CHAT, WIDE, '--clipboard-image-at-writing-anchor'),
    ('clipboard-images-respect-document-anchor-paged', CHAT, NARROW, '--clipboard-image-at-writing-anchor'),
    ('toolbar-attachment-respects-document-anchor', CHAT, WIDE, '--toolbar-file-uses-writing-anchor'),
    ('panel-wide', 'test-studio-panel-layout.py', WIDE),
    ('panel-narrow', 'test-studio-panel-layout.py', NARROW),
    ('settings-wide', 'test-studio-settings-layout.py', WIDE),
    ('settings-narrow', 'test-studio-settings-layout.py', NARROW),
)
EXTENDED = CORE + (
    ('chart-six-types', CHAT, WIDE, '--table-chart-types'),
    ('chart-selected-columns-only', CHAT, NARROW, '--table-chart-columns'),
    ('long-document-ai-scope', CHAT, NARROW, '--large-ai-range'),
    ('long-table-tiny-window', CHAT, 580, '--table-adapt'),
    ('paged-search', CHAT, NARROW, '--paged-search'),
    ('landscape-table-reflow', CHAT, 580, '--stable-page-reflow', '--verify-long-table-export'),
    ('long-page-table-row-anchor', CHAT, 885, '--page-row-anchor'),
    ('direct-edit-svg', CHAT, WIDE, '--svg'),
    ('editable-scenes-and-markers', CHAT, WIDE, '--marked-native-scenes'),
    ('all-chart-previews-wide', 'test-studio-chart-previews.py', WIDE),
    ('all-chart-previews-narrow', 'test-studio-chart-previews.py', NARROW),
    ('mind-map', CHAT, WIDE, '--mindmap'),
    ('whiteboard-groups', CHAT, WIDE, '--whiteboard-groups'),
    ('whiteboard-document-roundtrip-wide', CHAT, WIDE, '--native-manual-roundtrip'),
    ('whiteboard-document-roundtrip-narrow', CHAT, 580, '--native-manual-roundtrip'),
    ('whiteboard-delayed-export-wide', CHAT, WIDE, '--whiteboard-export-race'),
    ('whiteboard-delayed-export-narrow', CHAT, 580, '--whiteboard-export-race'),
    ('whiteboard-standalone-save-keeps-new-draft', CHAT, WIDE, '--whiteboard-source-save-race'),
    ('mindmap-standalone-save-keeps-new-draft', CHAT, WIDE, '--mindmap-source-save-race'),
    ('state-diagram', CHAT, WIDE, '--state-diagram'),
    ('ai-undo-later-edit', CHAT, NARROW, '--undo-receipt'),
    ('copy-ai-receipt', CHAT, NARROW, '--copy-ai-receipt'),
    ('marked-chart-replacement', CHAT, NARROW, '--marked-chart-replacement'),
    ('chart-keyboard-and-return-focus', CHAT, NARROW, '--chart-close-focus'),
    ('panel-short-desktop', 'test-studio-panel-layout.py', 885, '550'),
    ('panel-stacks-in-very-narrow-window', 'test-studio-panel-layout.py', 580, '780'),
    ('stacked-card-keeps-reading-anchor', CHAT, 580, '--side-card-reading-scroll', '--side-card-stacked-anchor'),
    ('stacked-card-keeps-authoring-anchor', CHAT, 580, '--side-card-authoring-scroll', '--side-card-stacked-anchor'),
    ('stacked-card-keeps-page-anchor', CHAT, 580, '--side-card-page-scroll', '--side-card-stacked-anchor'),
    ('settings-short-desktop', 'test-studio-settings-layout.py', 885, '550'),
    ('settings-keyboard-short-desktop', 'test-studio-settings-layout.py', 885, '550', '--keyboard'),
    ('all-chart-previews-short-desktop', 'test-studio-chart-previews.py', 885, '550'),
    ('chart-favorites-narrow-drop-and-reopen', 'test-studio-chart-previews.py', 580, '820', '--favorites-roundtrip'),
    ('chart-direct-bar-value', 'test-studio-chart-previews.py', 580, '820', '--direct-bar-value'),
    ('chart-direct-heatmap-cell-value', 'test-studio-chart-previews.py', 885, '820', '--direct-heatmap-value'),
    ('chart-xlsx-truncation-keeps-draft', 'test-studio-quick-charts.py', 900, '--xlsx-truncation'),
    ('chart-xlsx-skips-text-cover', 'test-studio-quick-charts.py', 900, '--xlsx-text-cover'),
    ('chart-xlsx-style-padding', 'test-studio-quick-charts.py', 900, '--xlsx-style-padding'),
    ('chart-xlsx-cache-not-recalculated', 'test-studio-quick-charts.py', 900, '--xlsx-formula-cache-roundtrip'),
    ('chart-xlsx-real-timeline-and-gantt', 'test-studio-quick-charts.py', 900, '--xlsx-schedule-real-dates'),
    ('chart-data-to-actual-pdf-and-word', 'test-studio-quick-charts.py', WIDE, '--xlsx-chart-export-roundtrip'),
    ('imported-chart-ai-edit-export-undo', CHAT, WIDE, '--imported-chart-ai-export'),
    ('chart-identifier-roles-and-explicit-override', 'test-studio-quick-charts.py', 900, '--identifier-columns'),
    ('ai-chart-explicit-value-target', 'test-studio-ai-chat.py', NARROW, '--ai-value-intent'),
    ('ai-chart-title-and-structure-atomic', 'test-studio-ai-chat.py', NARROW, '--structure-title-batch'),
    ('ai-chart-new-data-not-title-number', 'test-studio-ai-chat.py', NARROW, '--structure-data-segment'),
    ('ai-chart-structural-edit-roundtrip', 'test-studio-ai-chat.py', NARROW, '--structure'),
    ('ai-chart-header-after-edit', 'test-studio-ai-chat.py', WIDE, '--structure-chart-header'),
    ('chart-default-header-narrow', 'test-rich-document-render.py', 580, '--chart-header-fixture'),
    ('chart-bubble-diameter-is-visual', 'test-studio-chart-previews.py', 885, '820', '--direct-bubble-diameter'),
    ('chart-property-error-visible-in-narrow-pane', 'test-studio-chart-previews.py', 580, '820', '--direct-property-feedback'),
    ('chart-inline-action-describes-number', 'test-studio-chart-previews.py', 580, '820', '--direct-input-label'),
    ('chart-draft-undo-redo-keep-document', 'test-studio-chart-previews.py', 885, '820', '--chart-preview-history'),
    ('chart-title-does-not-recolor-points', 'test-studio-chart-previews.py', 885, '820', '--chart-title-preserves-palette'),
    ('chart-history-new-settings-baseline', 'test-studio-chart-previews.py', 885, '820', '--chart-history-settings-boundary'),
    ('chart-history-close-restored-clean-draft', 'test-studio-chart-previews.py', 885, '820', '--chart-history-close'),
    ('chart-subtitle-direct-and-settings', 'test-rich-document-render.py', 885, '--chart-subtitle-edit'),
    ('ai-chart-subtitle-and-structure-atomic', 'test-studio-ai-chat.py', NARROW, '--structure-subtitle-batch'),
    ('ai-connection-large-model-catalog', 'test-studio-loopback.py', 885, '--large-model-list'),
    ('ai-connection-ignore-closed-model-catalog', 'test-studio-loopback.py', 885, '--deferred-model-list'),
    ('ai-connection-save-retry-keeps-masked-draft', CHAT, 885, '--model-save-retry'),
    ('chart-subtitle-shared-layout-save-reopen', 'test-rich-document-render.py', 885, '--chart-subtitle-roundtrip'),
    ('chart-dual-axis-keeps-other-series', 'test-studio-chart-previews.py', 580, '820', '--direct-series=8'),
    ('chart-sankey-edge-direct-weight', 'test-studio-chart-previews.py', 580, '820', '--direct-sankey-edge'),
    ('chart-boxplot-inline-median', 'test-studio-chart-previews.py', 885, '820', '--direct-vector=13'),
    ('chart-candlestick-inline-close', 'test-studio-chart-previews.py', 885, '820', '--direct-vector=21'),
    ('chart-radar-vertex-edits-its-dimension', 'test-studio-chart-previews.py', 885, '820', '--direct-radar-vertex'),
    ('chart-gauge-direct-readout', 'test-studio-chart-previews.py', 580, '820', '--direct-gauge-readout'),
    ('chart-gauge-duplicate-tick-fallback', 'test-studio-chart-previews.py', 885, '820', '--direct-gauge-tick-ambiguity'),
    ('chart-waterfall-derived-total', 'test-studio-chart-previews.py', 885, '820', '--waterfall-derived'),
    ('chart-pareto-derived-percent', 'test-studio-chart-previews.py', 885, '820', '--pareto-derived'),
    ('chart-direct-horizontal-bar', 'test-studio-chart-previews.py', 885, '820', '--direct-series=5'),
    ('chart-direct-line-value', 'test-studio-chart-previews.py', 885, '820', '--direct-series=6'),
    ('chart-direct-area-value', 'test-studio-chart-previews.py', 885, '820', '--direct-series=7'),
    ('chart-resize-keeps-zoom-and-legend', 'test-rich-document-render.py', 580, '--resize-fixture'),
    ('chart-binary-export-local', 'test-rich-document-render.py', 885, '--resize-fixture', '--binary-chart-export'),
    ('chart-loading-then-render', 'test-rich-document-render.py', 580, '--resize-fixture', '--hold-chart', 'resume'),
    ('chart-loading-then-error', 'test-rich-document-render.py', 580, '--resize-fixture', '--hold-chart', 'fail'),
    ('reading-position-waits-for-charts', 'test-rich-document-render.py', 580, '--resize-fixture', '--hold-chart', 'resume', '--restore-reading', 'wait'),
    ('reading-wheel-wins-over-restore', 'test-rich-document-render.py', 580, '--resize-fixture', '--hold-chart', 'resume', '--restore-reading', 'wheel'),
    ('svg-layout-wide', 'test-studio-svg-layout.py', WIDE),
    ('svg-layout-narrow', 'test-studio-svg-layout.py', NARROW),
    ('svg-layout-keyboard-nudge', 'test-studio-svg-layout.py', NARROW, '--keyboard-svg-nudge'),
    ('svg-layout-keyboard-connect', 'test-studio-svg-layout.py', NARROW, '--keyboard-svg-connect'),
)


def digest_build(root):
    digest = sha256()
    for path in sorted(x for x in root.rglob('*') if x.is_file()):
        digest.update(path.relative_to(root).as_posix().encode('utf-8') + b'\x00')
        file_digest = sha256()
        with path.open('rb') as handle:
            for chunk in iter(lambda: handle.read(256 * 1024), b''):
                file_digest.update(chunk)
        digest.update(file_digest.digest())
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path, help='local Studio renderer output directory')
    parser.add_argument('--out', type=Path, required=True, help='new evidence directory')
    parser.add_argument('--suite', choices=('core', 'extended'), default='core')
    parser.add_argument('--jobs', type=int, choices=(1, 2, 3, 4), default=2)
    parser.add_argument('--timeout', type=int, default=120, help='seconds per case')
    parser.add_argument('--chromium', type=Path, help='override Playwright Chromium binary')
    args = parser.parse_args()
    root, out = args.dist.resolve(), args.out.resolve()
    if not (root / 'index.html').is_file():
        parser.error('dist must be a local renderer build with index.html')
    if out == root or root in out.parents:
        parser.error('the output directory must stay outside the build being tested')
    if out.exists() or args.timeout < 1:
        parser.error('provide a new output directory and a positive timeout')
    if args.chromium and not args.chromium.is_file():
        parser.error('Chromium binary does not exist')
    out.mkdir(parents=True)
    started = datetime.now(timezone.utc).isoformat()
    build_hash = digest_build(root)

    def run(case):
        case_id, script, width, *flags = case
        case_dir = out / case_id
        case_dir.mkdir()
        log = case_dir / 'run.log'
        env = dict(os.environ, QY_AI_SCREENSHOTS=str(case_dir))
        if args.chromium:
            env['QY_CHROMIUM'] = str(args.chromium.resolve())
        width_args = ['--width', str(width)] if script == 'test-rich-document-render.py' else [str(width)]
        command = [sys.executable, str(SCRIPTS / script), str(root), *width_args, *flags]
        begin = monotonic()
        with log.open('w', encoding='utf-8') as handle:
            try:
                code = subprocess.run(command, cwd=SCRIPTS.parent, env=env, stdout=handle,
                                      stderr=subprocess.STDOUT, timeout=args.timeout,
                                      check=False).returncode
            except subprocess.TimeoutExpired:
                code = 124
                handle.write('\nRenderer verification timed out.\n')
        success_lines = [line for line in log.read_text(encoding='utf-8', errors='replace').splitlines()
                         if line.startswith('PASS')]
        passed = code == 0 and bool(success_lines)
        row = dict(case=case_id, width=width, script=script, flags=flags, exit_code=code,
                   passed=passed, seconds=round(monotonic() - begin, 2),
                   checks=success_lines, log=f'{case_id}/run.log')
        print(('PASS' if passed else 'FAIL') + f' {case_id}: {row["seconds"]:.2f}s',
              flush=True)
        return row

    with ThreadPoolExecutor(max_workers=args.jobs) as executor:
        rows = list(executor.map(run, CORE if args.suite == 'core' else EXTENDED))
    total_ok = sum(row['passed'] for row in rows)
    unchanged = digest_build(root) == build_hash
    result = dict(suite=args.suite, started_utc=started,
                  finished_utc=datetime.now(timezone.utc).isoformat(),
                  build_sha256=build_hash, build_unchanged=unchanged,
                  passed=total_ok, failed=len(rows) - total_ok, cases=rows,
                  scope='local renderer, synthetic documents and desktop bridge; not Windows or real cloud model acceptance')
    (out / 'summary.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n',
                                      encoding='utf-8')
    print(f'{total_ok}/{len(rows)} passed; build unchanged: {unchanged}; summary: {out / "summary.json"}')
    return 0 if unchanged and total_ok == len(rows) else 1


if __name__ == '__main__':
    sys.exit(main())
