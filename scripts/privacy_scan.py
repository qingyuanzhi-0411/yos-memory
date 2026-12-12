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

SUFFIXES = {'.md', '.ps1', '.cmd', '.sh', '.js', '.json', '.yml', '.yaml',
            '.txt', '.py', '.html', '.css', '.toml'}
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
        return path.read_text(encoding='utf-8-sig').splitlines()
    except Exception:
        return []


def main():
    ap = argparse.ArgumentParser(description='隐私扫描')
    ap.add_argument('--root', default='.', help='要扫描的目录')
    ap.add_argument('--words-file', default='', help='自定义关键词文件（一行一个）')
    ap.add_argument('--max', type=int, default=60, help='最多显示多少条命中')
    args = ap.parse_args()

    root = Path(args.root).resolve()
    words = []
    if args.words_file:
        words = [w.strip() for w in read_lines(Path(args.words_file)) if w.strip()]

    files = []
    for path in root.rglob('*'):
        if not path.is_file():
            continue
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        if path.suffix.lower() in SUFFIXES:
            files.append(path)
    files.sort()

    hits = []
    for path in files:
        rel = path.relative_to(root).as_posix()
        for lineno, line in enumerate(read_lines(path), 1):
            for name, pattern in RULES:
                m = pattern.search(line)
                if not m:
                    continue
                if name == '邮箱' and (m.group(0).endswith(('example.com', 'example.org'))
                                       or m.group(0) == 'git@github.com'):
                    continue
                hits.append('%s:%d  %s' % (rel, lineno, name))
            for word in words:
                if word.lower() in line.lower():
                    hits.append('%s:%d  自定义词: %s' % (rel, lineno, word))

    print('==== 隐私扫描 %s ====' % datetime.now().strftime('%Y-%m-%d %H:%M'))
    print('  扫描 %d 个文本文件' % len(files))
    if not hits:
        print('  [OK] 没命中内置规则；人名/地名/群名仍需人读确认。')
        return 0
    print('  [!] %d 处命中：' % len(hits))
    for i, hit in enumerate(hits):
        if i >= args.max:
            print('      余下 %d 处未显示' % (len(hits) - args.max))
            break
        print('      ' + hit)
    return 1


if __name__ == '__main__':
    sys.exit(main())
