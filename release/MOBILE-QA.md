# Device acceptance for staging build 1.0.5+7

Run scripts/mobile-check.sh with the full Flutter checkout and staging endpoints. Keep personal content out of screenshots and logs. Use synthetic accounts and a staffed test queue. Nothing here authorizes contacting a real emergency service. Record device, OS, build, pass or failure, and a short observation for each row.

| Scenario | Acceptance |
|---|---|
| Fresh install and upgrade | Android fresh install, iOS test build and upgrade from build 6. Verify logo under light, dark and Android themed icon settings, correct account, saved settings and first-run labels. |
| Guest migration | Open a protected screen while a legacy token is still valid. Verify binding, restart and confirm access. Repeat with an expired legacy token on a disposable account. Expect a refusal. Resolve recovery and historical guest data access before releasing. |
| Chat | Felicia and Feelix, long text, keyboard, correction, new topic and interrupted response. No repeated submission or messages crossing sessions. Test consent off, on, missing encryption key, revocation, purge and relaunch. |
| Support | Test queue only. Validate the urgent route offline and online. Verify a staff claim, first response, receipt on the same account, an unavailable team, re-entry and a closed case. Do not imply a reply was received by a guest without a return channel. |
| Check-in and journal | Select mood at large font size. Check locked titles, relock after backgrounding, blocked microphone, record and stop, cancel deletion, confirm deletion, retry after file failure and switch account. Verify file removal and separate written entry. |
| Community and counselling | Switch age groups on slow network. Submit pending post, approve and remove. Verify pending content stays private. Exercise counsellor message, audio upload, callbacks, unavailable staff and duplicate claim. |
| Notifications and account | Deny and allow notifications. Confirm lock-screen privacy, push opening correct account, read status and token replacement. Delete disposable account, relaunch and inspect local journal, credentials and files. |
| Accessibility and resilience | Screen readers, 200% type, landscape, reduced motion, narrow phone, dark theme. Check reading order, clipping, touch targets, error announcements, slow network and process restart across home, help, settings and resources. |
