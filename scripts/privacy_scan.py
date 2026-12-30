#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""隐私扫描 —— 提交/推送前扫一遍敏感信息（Windows / macOS / Linux 通用）。

查什么（正则，命中即报）：
  - 18 位身份证
  - 11 位手机号
  - 邮箱（示例域名 example.com/org 与 git@github.com 除外）
  - GitHub token（ghp_ / github_pat_）、OpenAI key（sk-）、私钥头
  - 自己加的关键词（--words-file，一行一个）

它查不了语义：人名、单位、群名、家庭信息这些得靠人读。

用法：
  python3 scripts/privacy_scan.py --root .
  python3 scripts/privacy_scan.py --root . --words-file my-words.txt
Windows：
  py -3 scripts\\privacy_scan.py --root .
"""

import argparse
import os
import re
import sys
from datetime import datetime
from pathlib import Path

# Windows 控制台可能不是 UTF-8：遇到不认识的字符替换掉，别让输出崩掉。
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors='replace')
    except Exception:
        pass

# 只扫已知文本类型，避免读图片/压缩包。除原有类型外，补上仓库和其他项目常见的文本扩展
# （尤其 .mjs：公开插件的测试就在这个扩展名里）。
SUFFIXES = {
    '.md', '.markdown', '.mdx', '.txt', '.rst', '.tex', '.log',
    '.ps1', '.psm1', '.psd1', '.cmd', '.bat', '.sh', '.bash', '.zsh', '.fish',
    '.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx',
    '.json', '.jsonc', '.json5', '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf',
    '.py', '.pyw', '.rb', '.php', '.pl', '.lua', '.sql', '.r', '.go', '.rs',
    '.java', '.kt', '.kts', '.c', '.h', '.cc', '.cpp', '.cxx', '.hpp', '.cs', '.swift',
    '.html', '.htm', '.xml', '.svg', '.vue', '.svelte', '.css', '.scss', '.sass', '.less',
    '.csv', '.tsv', '.env',
}
SKIP_DIRS = {'.git', 'node_modules', '__pycache__', '_bak'}

RULES = [
    ('身份证(18位)', re.compile(r'(?<!\d)\d{17}[\dXx](?!\d)')),
    ('手机号(11位)', re.compile(r'(?<!\d)1[3-9]\d{9}(?!\d)')),
    ('邮箱', re.compile(r'[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}')),
    ('GitHub token', re.compile(r'\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b')),
    ('API key(sk-)', re.compile(r'\bsk-[A-Za-z0-9_\-]{16,}\b')),
    ('私钥', re.compile(r'-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----')),
]


def read_lines(path):
    try:
        raw = path.read_bytes()
    except OSError as exc:
        raise RuntimeError('读取失败：%s（%s）' % (path, exc)) from exc
    try:
        return raw.decode('utf-8-sig').splitlines()
    except UnicodeDecodeError as exc:
        raise RuntimeError('不是有效的 UTF-8 文本：%s（%s）' % (path, exc)) from exc


def allowed_email(address):
    """只有精确的示例域名和 git@github.com 才豁免。"""
    local, sep, domain = address.lower().rpartition('@')
    if not sep:
        return False
    return domain in ('example.com', 'example.org') or (local + sep + domain) == 'git@github.com'


def collect_files(root):
    """遍历确定的文本文件；目录读取错误直接上抛，不静默漏扫。"""
    def fail(error):
        raise error

    files = []
    for base, dirs, names in os.walk(root, onerror=fail):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in names:
            path = Path(base) / name
            if path.is_file() and path.suffix.lower() in SUFFIXES:
                files.append(path)
    files.sort()
    return files


def main():
    ap = argparse.ArgumentParser(description='隐私扫描')
    ap.add_argument('--root', default='.', help='要扫描的目录')
    ap.add_argument('--words-file', default='', help='自定义关键词文件（一行一个）')
    ap.add_argument('--max', type=int, default=60, help='最多显示多少条命中')
    args = ap.parse_args()

    root = Path(args.root).resolve()
    if not root.is_dir():
        print('[ERR] 扫描根目录不存在或不是目录：%s' % root, file=sys.stderr)
        return 2
    words = []
    if args.words_file:
        words_path = Path(args.words_file)
        try:
            words = [w.strip() for w in read_lines(words_path) if w.strip()]
        except RuntimeError as exc:
            print('[ERR] 自定义词表不可读：%s' % exc, file=sys.stderr)
            return 2

    try:
        files = collect_files(root)
    except OSError as exc:
        print('[ERR] 扫描目录失败：%s（%s）' % (root, exc), file=sys.stderr)
        return 2

    hits = []
    errors = []
    for path in files:
        rel = path.relative_to(root).as_posix()
        try:
            lines = read_lines(path)
        except RuntimeError as exc:
            errors.append(str(exc))
            continue
        for lineno, line in enumerate(lines, 1):
            for name, pattern in RULES:
                for m in pattern.finditer(line):
                    if name == '邮箱' and allowed_email(m.group(0)):
                        continue
                    hits.append('%s:%d  %s' % (rel, lineno, name))
            lower_line = line.lower()
            for word in words:
                needle = word.lower()
                start = 0
                while needle:
                    at = lower_line.find(needle, start)
                    if at < 0:
                        break
                    hits.append('%s:%d  自定义词: %s' % (rel, lineno, word))
                    start = at + len(needle)

    print('==== 隐私扫描 %s ====' % datetime.now().strftime('%Y-%m-%d %H:%M'))
    print('  扫描 %d 个文本文件' % len(files))
    if errors:
        print('  [ERR] %d 个候选文本文件未能完整扫描：' % len(errors), file=sys.stderr)
        for error in errors:
            print('      ' + error, file=sys.stderr)
    if not hits:
        if errors:
            print('  [!] 有读取错误，隐私检查未完成，本次不算通过。')
        else:
            print('  [OK] 没命中内置规则；人名/地名/群名仍需人读确认。')
        return 2 if errors else 0
    print('  [!] %d 处命中：' % len(hits))
    for i, hit in enumerate(hits):
        if i >= args.max:
            print('      余下 %d 处未显示' % (len(hits) - args.max))
            break
        print('      ' + hit)
    return 2 if errors else 1


if __name__ == '__main__':
    sys.exit(main())
