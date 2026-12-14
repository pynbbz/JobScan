# Upstream JobSpy Directory

`vendor/JobSpy/` is intentionally excluded from Git via `.gitignore`.

This repository provides only the decoupled Web UI/UX, local adapter layer, and launcher scripts — it does **not** redistribute `speedyapply/JobSpy`.

On first launch (`Launch JobScan.bat`, `.\scripts\start.ps1`, `.\scripts\dev.ps1`, or `.\scripts\setup.ps1`), the latest upstream [`speedyapply/JobSpy`](https://github.com/speedyapply/JobSpy) repository is automatically cloned into `vendor/JobSpy/`.

Do not edit files inside `vendor/JobSpy/` so upstream updates via the Web UI or `.\scripts\update-jobspy.ps1` always stay conflict-free.
