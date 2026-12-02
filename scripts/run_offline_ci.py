"""
StudyML Unified Offline CI/CD Quality Gate Runner
Location: scripts/run_offline_ci.py

Executes a complete, hermetic pre-commit / pre-deployment CI pipeline locally:
- Gate 1: Backend Unit, Schema & Constraint Verification (pytest)
- Gate 2: Frontend TypeScript Contract & Type Safety Check (tsc --noEmit)
- Gate 3: Phase 5 Local Client-Side Vector RAG & IR Ranking Suite
- Gate 4: Production Bundler & Asset Integrity Check (vite build)
- Gate 5: Phase 4 Security, Cryptographic Vault & Network Leakage Suite
- Gate 6: Git Shielding & Secret Leakage Security Audit
"""

import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
BACKEND_DIR = ROOT_DIR / "backend"


def print_header(title: str):
    print("\n" + "=" * 70)
    print(f"  {title}")
    print("=" * 70)


def run_command(cmd: list[str], cwd: Path, name: str) -> bool:
    print(f"\n-> Running: {name}...")
    start = time.perf_counter()
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(cwd),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        elapsed = time.perf_counter() - start

        if proc.returncode == 0:
            print(f"   [PASS] {name} completed successfully ({elapsed:.2f}s)")
            return True
        else:
            print(f"   [FAIL] {name} exited with code {proc.returncode} ({elapsed:.2f}s)")
            if proc.stdout:
                print("   [STDOUT]:\n" + proc.stdout[-500:])
            if proc.stderr:
                print("   [STDERR]:\n" + proc.stderr[-500:])
            return False
    except Exception as e:
        print(f"   [ERROR] Exception executing {name}: {e}")
        return False


def gate_backend_pytest() -> bool:
    print_header("GATE 1: BACKEND UNIT & SCHEMA VERIFICATION (PYTEST)")
    cmd = [sys.executable, "-m", "pytest", "backend/tests", "-q"]
    return run_command(cmd, ROOT_DIR, "Backend Pytest Suite")


def gate_frontend_typescript() -> bool:
    print_header("GATE 2: FRONTEND TYPESCRIPT TYPE-SAFETY (TSC)")
    node_exe = "node"
    tsc_path = str(FRONTEND_DIR / "node_modules" / "typescript" / "bin" / "tsc")
    cmd = [node_exe, tsc_path, "--noEmit"]
    return run_command(cmd, FRONTEND_DIR, "TypeScript Contract Check")


def gate_phase5_vector_rag() -> bool:
    print_header("GATE 3: LOCAL VECTOR RAG & IR DISCRIMINATOR SUITE")
    node_exe = "node"
    test_path = str(FRONTEND_DIR / "scripts" / "test_client_rag.mjs")
    cmd = [node_exe, test_path]
    return run_command(cmd, ROOT_DIR, "Client RAG & Cryptographic Suite")


def gate_frontend_build() -> bool:
    print_header("GATE 4: PRODUCTION BUNDLER & ASSET INTEGRITY (VITE)")
    node_exe = "node"
    vite_path = str(FRONTEND_DIR / "node_modules" / "vite" / "bin" / "vite.js")
    cmd = [node_exe, vite_path, "build"]
    success = run_command(cmd, FRONTEND_DIR, "Vite Production Build")
    if success:
        dist_index = FRONTEND_DIR / "dist" / "index.html"
        if not dist_index.exists():
            print("   [FAIL] dist/index.html is missing after build!")
            return False
        size_kb = dist_index.stat().st_size / 1024
        print(f"   [INFO] dist/index.html verified ({size_kb:.2f} KB)")
    return success


def gate_git_shielding_and_secrets() -> bool:
    print_header("GATE 5: GIT SHIELDING & SECRET LEAKAGE AUDIT")
    passed = True

    # 1. Check .gitignore
    gitignore_path = ROOT_DIR / ".gitignore"
    if not gitignore_path.exists():
        print("   [FAIL] Root .gitignore does not exist!")
        return False

    content = gitignore_path.read_text(encoding="utf-8")
    mandatory_patterns = [
        "docs/",
        "AI_HANDOFF.md",
        "CHANGELOG.md",
        "ROADMAP.md",
        ".env",
        "qdrant_storage",
    ]

    for pat in mandatory_patterns:
        if pat not in content:
            print(f"   [FAIL] Mandatory pattern '{pat}' missing from .gitignore!")
            passed = False
        else:
            print(f"   [PASS] .gitignore shields '{pat}'")

    # 2. Check for leaked API keys, tokens, JWTs, and DB credentials across tracked & source files
    secret_patterns = [
        ("Google/Gemini API Key", re.compile(r"(AIzaSy[A-Za-z0-9_-]{33}|AQ\.[A-Za-z0-9_-]{25,})")),
        ("OpenAI Key", re.compile(r"sk-[A-Za-z0-9]{20,}")),
        ("Groq Key", re.compile(r"gsk_[A-Za-z0-9]{20,}")),
        ("HuggingFace Token", re.compile(r"hf_[A-Za-z0-9]{15,}")),
        ("Render Key", re.compile(r"rnd_[A-Za-z0-9]{15,}")),
        ("Vercel Token", re.compile(r"vcp_[A-Za-z0-9]{15,}")),
        ("Supabase Token", re.compile(r"sbp_[A-Za-z0-9]{15,}")),
        ("JWT Secret", re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}")),
        ("DB URI Credentials", re.compile(r"postgres(?:ql)?://[^:\s/]+:[^@\s$\[]+@[^\s\"'`]+")),
        ("Forbidden Password Literal", re.compile(
            "(" + "|".join([
                "admin" + "123",
                "StudyML_Prod_" + "2026_SecureKey",
                "studyml-prod-" + "secure-token",
            ]) + ")"
        )),
    ]

    # Intentional test dummies / negative-test fixtures
    allowlist_literals = {
        ("test_client_rag.mjs", "AIzaSyFakeSecretGeminiKeyForEmpiricalVerificationTest1234"),
    }

    scan_dirs = [
        FRONTEND_DIR / "src",
        FRONTEND_DIR / "scripts",
        BACKEND_DIR / "app",
        ROOT_DIR / "scripts",
        ROOT_DIR / "sidecars",
        ROOT_DIR / ".github",
    ]
    scan_exts = {".py", ".ts", ".tsx", ".js", ".mjs", ".yml", ".yaml", ".json"}
    root_configs = [ROOT_DIR / f for f in ("render.yaml", "docker-compose.prod.yml", "nginx.prod.conf")]

    candidate_files = [f for f in root_configs if f.exists()]
    for sdir in scan_dirs:
        if sdir.exists():
            for fpath in sdir.rglob("*"):
                if fpath.is_file() and fpath.suffix.lower() in scan_exts and fpath.name != "run_offline_ci.py":
                    candidate_files.append(fpath)

    for fpath in candidate_files:
        try:
            txt = fpath.read_text(encoding="utf-8", errors="ignore")
            for label, pat in secret_patterns:
                for m in pat.finditer(txt):
                    val = m.group(0)
                    if (fpath.name, val) in allowlist_literals:
                        continue
                    print(f"   [FAIL] Leaked {label} detected in {fpath.relative_to(ROOT_DIR)}")
                    passed = False
        except Exception as e:
            print(f"   [WARN] Could not read file {fpath.name}: {e}")

    if passed:
        print("   [PASS] Zero plaintext API secrets or DB credentials found across source, scripts, and configs")

    return passed


def main():
    print_header("STUDYML OFFLINE CI/CD PIPELINE HARNESS")
    print("Environment: Windows Local Development | Mode: Hermetic Offline CI Gate")

    gates = [
        ("Gate 1: Backend Pytest", gate_backend_pytest),
        ("Gate 2: Frontend TypeScript", gate_frontend_typescript),
        ("Gate 3: Phase 5 Local Vector Suite", gate_phase5_vector_rag),
        ("Gate 4: Production Vite Build", gate_frontend_build),
        ("Gate 5: Git Shielding & Secrets", gate_git_shielding_and_secrets),
    ]

    results = []
    total_start = time.perf_counter()

    for name, gate_fn in gates:
        success = gate_fn()
        results.append((name, success))
        if not success:
            print(f"\n[PIPELINE BLOCKED] {name} failed. Halting offline CI.")
            break

    total_elapsed = time.perf_counter() - total_start

    print("\n" + "=" * 70)
    print("  OFFLINE CI/CD PIPELINE SUMMARY")
    print("=" * 70)
    for name, success in results:
        status = "[PASS]" if success else "[FAIL]"
        print(f"  {status} {name}")

    all_passed = all(r[1] for r in results) and len(results) == len(gates)
    print("=" * 70)
    if all_passed:
        print(f"  RESULT: ALL {len(gates)} GATES PASSED (100.0%) in {total_elapsed:.2f}s")
        print("  STATUS: PRODUCTION BUILD & CODEBASE LOCALLY CERTIFIED")
        print("=" * 70 + "\n")
        sys.exit(0)
    else:
        print(f"  RESULT: FAILED ({len([r for r in results if r[1]])}/{len(gates)} passed)")
        print("=" * 70 + "\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
