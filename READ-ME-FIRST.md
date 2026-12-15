> Start with V4-START-HERE.md. The notes below describe the previous baseline.

# Serevo · Audited staging source

Read AUDIT.md first for current findings and tests. The other original manifests and model results describe earlier runs. See audit/changes.txt for the revision list. Use qwen4b/README.md for the v3 model.

Based on the supplied Serevo Audit Package, version 1.0.4+6. The original AUDIT-MANIFEST describes the incoming project and its prior tests. The app ID and version are unchanged. This is a source update with restored v3 training weights and no signing keys. Use the complete development checkout for native dependencies omitted by the audit export. Review UI-CHANGES.txt to apply this update selectively.

## Visual changes

- New vector symbol, standalone wordmark combination, one-colour variants and store artwork in brand-assets. Android, iOS, web, Windows, macOS, dashboard and promotional assets updated. Notification artwork has a separate transparent silhouette. The adaptive Android foreground and monochrome XML resources are already included. No launcher generator run is required. Recheck the monochrome layer if regenerating with flutter_launcher_icons.
- The splash, sign-in, home and conversation screens use a shared mark. The selected companion updates on Home when the user switches in chat. Urgent help remains in the home app bar while scrolling. The chat welcome screen drops the pulsing mascot, labels history status, keeps consent controls and lets users select message text.
- Check-ins use adaptive mood choices with a visible selection indicator. The journal hides locked titles in the list and asks for confirmation before deletion. Settings exposes theme choices directly. Saved items are linked from Resources. The community composer expands on demand. Stale responses are ignored when switching age groups. Counselling options share a simple list and indicate that responses may take time.

## Checks and handoff

Dashboard Vite production build and TypeScript no-emit check passed. All 118 Dart files under lib and test, including 17 updated files, passed an offline syntax parse. XML and SVG parsing, Apple and web icon dimensions, Android launcher and notification density sizes, store dimensions, navigation path references and presence of all original project paths were checked.

Flutter startup was previously blocked by automatic approval review over a cloud metadata request. Flutter analysis, widget tests and native builds for this revision remain unverified. Three new widget tests in serevo/test/brand_test.dart cover theme selection, size and accessible branding. Run flutter analyze and flutter test in the complete release checkout. On a test device verify small screens, large type, keyboard, light and dark modes, Android themed icons and notification visibility. Check the Play listing preview and bump the build number before a new submission. No app or public listing was changed remotely.
