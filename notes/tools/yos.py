#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""YOS notes CLI —— Windows / macOS / Linux 通用。

一个 Python 文件装下全部命令，各端只做薄包装：
  Windows:  tools\\notes.cmd   （py -3 或 python）
  macOS/Linux: tools/notes     （python3）

命令：
  notes find <关键词> [-Context N] [-Title] [-Max N]   在全部 md 里搜字面
  notes index [-Full]                                 文件清单；-Full 展开 H2
  notes mem [-Show N]                                 最近 N 条记忆
  notes mem -Note "..." [-Tag 环境] [-Force]          预览 / 写入记忆
  notes check [-NoSnapshot]                           体积体检，随后跑 lint
  notes lint [-Max N]                                 断链 / 缺脚本 / 未来日期
  notes selftest [-Full] [-Record N/10] [-Status]     出题 / 记分 / 看状态
  notes snapshot [-Force]                             整目录快照（保留 14 天）

只依赖 Python 3.8+ 标准库；不调用模型，不产生 token 费用。
"""

import argparse
import hashlib
import json
import re
import shutil
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

if sys.version_info < (3, 8):
    sys.stderr.write('需要 Python 3.8+，当前版本：%s\n' % sys.version.split()[0])
    sys.exit(1)

# Windows 控制台可能不是 UTF-8：遇到不认识的字符替换掉，别让输出崩掉。
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors='replace')
    except Exception:
        pass

ROOT = Path(__file__).resolve().parent.parent
BAK = ROOT / '_bak'
README_ENCODINGS = 'utf-8-sig'


# ---------------------------------------------------------------- 基础工具

def read_text(path):
    return Path(path).read_text(encoding=README_ENCODINGS)


def read_lines(path):
    text = read_text(path)
    return text.splitlines()


def write_text(path, text):
    with open(path, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write(text)


def append_text(path, text):
    with open(path, 'a', encoding='utf-8', newline='\n') as fh:
        fh.write(text)


def md_files():
    return sorted((p for p in ROOT.glob('*.md') if p.is_file()),
                  key=lambda p: p.name.lower())


def kb(n):
    return n / 1024.0


def now_text():
    return datetime.now().strftime('%Y-%m-%d %H:%M')


# ---------------------------------------------------------------- find

def cmd_find(args):
    pattern = args.pattern
    needle = pattern.lower()
    total = 0
    truncated = False
    for path in md_files():
        lines = read_lines(path)
        hits = []
        in_code = False
        for i, line in enumerate(lines):
            if re.match(r'^\s*```', line):
                in_code = not in_code
                continue
            if args.title and in_code:
                continue
            if args.title and not line.startswith('#'):
                continue
            if needle in line.lower():
                hits.append(i)
        if not hits:
            continue
        print('=== %s   命中 %d 处 ===' % (path.name, len(hits)))
        for i in hits:
            total += 1
            if total > args.max:
                truncated = True
                break
            start = max(0, i - args.context)
            end = min(len(lines) - 1, i + args.context)
            for k in range(start, end + 1):
                mark = '>' if k == i else ' '
                text = lines[k]
                if len(text) > 160:
                    text = text[:160] + '…'
                print('  %s%4d: %s' % (mark, k + 1, text))
            if args.context > 0 and i < end:
                print('        ---')
        print('')
    if total == 0:
        print('没有命中：' + pattern)
    elif truncated:
        print('（命中超过 %d 条，已截断；-Max N 可放宽）' % args.max)
    return 0


# ---------------------------------------------------------------- index

def file_tag(name):
    if name == 'AGENTS.md':
        return '[每会话加载]'
    if name in ('MEMORY.md', 'PERSONA.md', 'HANDOFF.md'):
        return '[开场读]'
    if name == 'SELFTEST.md':
        return '[题库]'
    if '归档' in name:
        return '[旧档]'
    if name.endswith('-人读.md'):
        return '[人物]'
    return ''


def h2_headings(path):
    out = []
    in_code = False
    for lineno, line in enumerate(read_lines(path), 1):
        if re.match(r'^\s*```', line):
            in_code = not in_code
            continue
        if in_code:
            continue
        m = re.match(r'^##\s+(.+)$', line)
        if m:
            out.append((lineno, m.group(1).strip()))
    return out


def cmd_index(args):
    files = md_files()
    total = sum(p.stat().st_size for p in files)
    if args.full:
        print('==== 标题索引（%d 个文件）====' % len(files))
        print('')
    else:
        print('==== 文件清单（%d 个 / %.1f KB）====' % (len(files), kb(total)))
        print('')
    for path in files:
        size = path.stat().st_size
        tag = file_tag(path.name)
        headings = h2_headings(path)
        if args.full:
            print('--- %s  %.1f KB  H2×%d  %s' % (path.name, kb(size), len(headings), tag))
            for lineno, text in headings:
                print('  %4d  %s' % (lineno, text))
            print('')
        else:
            line = '%-34s %6.1f KB  H2×%2d  %s' % (path.name, kb(size), len(headings), tag)
            print(line.rstrip())
    print('')
    if args.full:
        print('合计 %d 个 / %.1f KB；行号可以直接给 read 的 offset 用。' % (len(files), kb(total)))
    else:
        print('合计 %d 个 / %.1f KB。想看某一节：notes index -Full；想搜字面：notes find'
              % (len(files), kb(total)))
    return 0


# ---------------------------------------------------------------- mem

MEMORY_HEADER = """# MEMORY —— 跨会话的事实库

> 这一份不参与上下文压缩，用来给新会话还原状态。
> 写入：`tools/notes mem -Note "..."`；读取：`tools/notes mem -Show 30`

---

"""


def cmd_mem(args):
    store = Path(args.store) if args.store else (ROOT / 'MEMORY.md')
    store = store.resolve()
    if args.note is None:
        if not store.exists():
            print('记忆文件不存在：%s' % store)
            return 0
        if args.show < 0:
            print('-Show 不能为负数：%s' % args.show)
            return 2
        entries = [ln for ln in read_lines(store) if re.match(r'^- \*\*\d{4}-\d{2}-\d{2}', ln)]
        if not entries:
            print('还没有任何条目。')
            return 0
        take = min(args.show, len(entries))
        print('共 %d 条，下面是最后 %d 条：' % (len(entries), take))
        print('')
        listed = entries[-take:] if take > 0 else []
        for entry in listed:
            print(entry)
        return 0
    note = args.note.strip()
    if not note:
        print('没有提供内容。示例：notes mem -Note "..."')
        return 1
    stamp = now_text()
    body = note.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    body = '\n  '.join(body)
    entry = '- **%s** [%s] %s' % (stamp, args.tag, body)
    if not args.force:
        print('[预览，尚未写入] 目标：%s' % store)
        print('  ' + entry)
        print('')
        print('确认没问题后，加 -Force 再执行一次。')
        return 0
    if not store.exists():
        try:
            store.parent.mkdir(parents=True, exist_ok=True)
            write_text(store, MEMORY_HEADER)
        except OSError as exc:
            print('无法创建记忆文件：%s（%s）' % (store, exc))
            return 1
        print('已生成记忆文件：%s' % store)
    append_text(store, entry + '\n')
    print('已写入 -> %s' % store)
    print('  ' + entry)
    return 0


# ---------------------------------------------------------------- check

CAPS = {
    'AGENTS.md': 6144,
    'MEMORY.md': 6144,
    'PERSONA.md': 10240,
    'WORKSPACE.md': 12288,
    'HANDOFF.md': 20480,
    'SELFTEST.md': 16384,
}
DEFAULT_CAP = 24576
OPENING = ['AGENTS.md', 'MEMORY.md', 'PERSONA.md', 'HANDOFF.md']
OPENING_BUDGET = 32768


def cmd_check(args):
    files = md_files()
    over = near = 0
    total = 0
    today_name = date.today().strftime('%Y-%m-%d')
    to_backup = []
    print('==== 体积体检 %s ====' % now_text())
    print('')
    print('  %-22s %9s %9s %6s  %s' % ('文件', '大小', '上限', '占比', '状态'))
    for path in files:
        cap = CAPS.get(path.name, DEFAULT_CAP)
        size = path.stat().st_size
        total += size
        pct = int(round(size * 100.0 / cap)) if cap > 0 else 0
        if size > cap:
            state = '超线'
            act = '先删：过时结论 -> 压缩 -> 移历史'
            over += 1
        elif size > cap * 0.8:
            state = '接近'
            act = '下次改动时顺手压缩'
            near += 1
        else:
            state = 'OK'
            act = ''
        mark = ('  <- ' + act) if state != 'OK' else ''
        if state in ('超线', '接近'):
            to_backup.append(path)
        print('  %-22s %8d B %8d B %5d%%  %s%s' % (path.name, size, cap, pct, state, mark))
    boot = 0
    missing = []
    for name in OPENING:
        p = ROOT / name
        if p.exists():
            boot += p.stat().st_size
        else:
            missing.append(name)
    print('')
    if missing:
        print('  [!] 开场要读的四份文件缺：%s' % ', '.join(missing))
    else:
        print('  必读四件：%d B / %d B（%d%%）' % (boot, OPENING_BUDGET,
                                                int(round(boot * 100.0 / OPENING_BUDGET))))
        if boot > OPENING_BUDGET:
            print('  [!] 超总预算：在四份之间取舍——规矩留 AGENTS，事实留 MEMORY，其余压成指针。')
            over += 1
    oldest = min(files, key=lambda p: p.stat().st_mtime, default=None)
    if oldest is not None:
        days = (date.today() - date.fromtimestamp(oldest.stat().st_mtime)).days
        print('  最久没改：%s（%d 天前）——结论可能过时，用前先验。' % (oldest.name, days))
    print('  合计：%d 份 / %.1f KB' % (len(files), kb(total)))
    backed_up = 0
    for path in to_backup:
        try:
            BAK.mkdir(parents=True, exist_ok=True)
            dst_bak = BAK / ('%s_%s' % (today_name, path.name))
            if not dst_bak.exists():
                shutil.copy2(path, dst_bak)
                backed_up += 1
        except OSError as exc:
            print('  [!] 版本备份失败：%s (%s)' % (path.name, exc))
    if backed_up:
        print('  版本轮替：新增 %d 份备份' % backed_up)
    else:
        print('  版本轮替：无新增备份')
    if not args.no_snapshot:
        out = cmd_snapshot(argparse.Namespace(force=False))
        for line in out:
            print('  ' + line)
    print('')
    if over == 0 and near == 0:
        print('  结论：都在限内，无需处理。')
    else:
        print('  结论：%d 项超线、%d 项接近，先处理超线的。' % (over, near))
    print('')
    lint_issues = cmd_lint(argparse.Namespace(max=40))
    return 1 if lint_issues else 0


# ---------------------------------------------------------------- lint

def _exists(rel):
    """相对笔记根的引用是否存在；大小写按平台语义。"""
    return (ROOT / rel).exists()


def cmd_lint(args):
    issues = []
    link_re = re.compile(r'\]\(([^)\s]+\.md[^)\s]*)\)')
    tool_re = re.compile(r'\b(tools|scripts)[\\/]([A-Za-z0-9_.\-]+)')
    date_re = re.compile(r'\b(20\d{2})-(\d{2})-(\d{2})\b')
    today = date.today()
    for path in md_files():
        lines = read_lines(path)
        for lineno, line in enumerate(lines, 1):
            for m in link_re.finditer(line):
                target = m.group(1)
                if target.startswith(('http:', 'https:', 'mailto:')):
                    continue
                target = target.split('#')[0]
                if target and not (ROOT / target).exists():
                    issues.append('%s:%d  链到的文件不存在：%s' % (path.name, lineno, target))
            for m in tool_re.finditer(line):
                rel = m.group(1) + '/' + m.group(2)
                if not _exists(rel):
                    issues.append('%s:%d  引用的脚本不存在：%s' % (path.name, lineno, rel))
            for m in date_re.finditer(line):
                try:
                    d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
                except ValueError:
                    continue
                if d > today:
                    issues.append('%s:%d  日期在将来：%s' % (path.name, lineno, m.group(0)))
    print('==== 静态检查（%s）====' % now_text())
    if not issues:
        print('  [OK] 没有发现断链、缺脚本或未来日期')
    else:
        print('  [!] %d 处有问题：' % len(issues))
        for i, issue in enumerate(issues):
            if i >= args.max:
                print('      …还有 %d 处未列出（用 -Max N 调大）' % (len(issues) - args.max))
                break
            print('      ' + issue)
    return len(issues)


# ---------------------------------------------------------------- selftest

SELFTEST_FILES = ['AGENTS.md', 'MEMORY.md', 'PERSONA.md', 'HANDOFF.md']
STATUS_LINE = re.compile(r'^- \*\*(审计|核验|工具|回归)\*\*：')


def opening_hash():
    parts = []
    for name in SELFTEST_FILES:
        p = ROOT / name
        if not p.exists():
            return 'missing'
        if name == 'HANDOFF.md':
            text = read_text(p).lstrip('\ufeff')
            kept = [ln for ln in text.splitlines() if not STATUS_LINE.match(ln)]
            parts.append('\n'.join(kept).encode('utf-8'))
        else:
            parts.append(p.read_bytes())
    return hashlib.sha256(b''.join(parts)).hexdigest()[:12]


def _load_state(path):
    try:
        return json.loads(read_text(path))
    except Exception:
        return None


def _question_section(args):
    if args.full:
        return {'mode': '20', 'section': '十、20 题回归', 'label': '十',
                'expect': 20, 'title': '回归（20 题）', 'denom': '20',
                'state': BAK / 'selftest-full-state.json',
                'log': BAK / 'selftest-full.log', 'record_label': '回归'}
    return {'mode': '10', 'section': '九、自测', 'label': '九',
            'expect': 10, 'title': '自测（10 题）', 'denom': '10',
            'state': BAK / 'selftest-state.json',
            'log': BAK / 'selftest.log', 'record_label': '自测'}


def cmd_selftest(args):
    cfg = _question_section(args)
    cur_hash = opening_hash()
    state = _load_state(cfg['state'])
    if args.status and args.record:
        print('查询和记账不能同时指定：-Status 只读状态。')
        return 1
    last_txt = '尚无记录（第一次跑）'
    change_txt = '无基线'
    if state:
        last_txt = '%s ｜ %s' % (state.get('time', ''), state.get('score', ''))
        if str(state.get('hash', '')) == cur_hash:
            change_txt = '四份文件自上次记账后没有变动'
        else:
            change_txt = '四份文件有变动：%s -> %s' % (state.get('hash', ''), cur_hash)
    if args.status:
        print('%s ｜ 上次成绩：%s ｜ %s' % (cfg['title'], last_txt, change_txt))
        if cfg['log'].exists():
            print('日志文件：%s（最后 3 行）' % cfg['log'])
            for line in read_lines(cfg['log'])[-3:]:
                print('  ' + line)
        return 0
    if args.record:
        score = args.record.strip()
        m = re.match(r'^(\d{1,2})/' + cfg['denom'] + '$', score)
        if not m or int(m.group(1)) > int(cfg['denom']):
            print('成绩写法不对：%s（应为 0/%s 到 %s/%s）' % (score, cfg['denom'], cfg['denom'], cfg['denom']))
            return 1
        note = (args.note or '').strip()
        stamp = now_text()
        line = '%s | %s | hash %s | %s' % (stamp, score, cur_hash, note)
        BAK.mkdir(parents=True, exist_ok=True)
        append_text(cfg['log'], line + '\n')
        write_text(cfg['state'], json.dumps({
            'time': stamp, 'score': score, 'hash': cur_hash,
            'note': note, 'mode': cfg['mode'],
        }, ensure_ascii=False, indent=2))
        print('已记账（%s）：%s' % (cfg['record_label'], line))
        return 0
    doc = ROOT / 'SELFTEST.md'
    if not doc.exists():
        print('题面文件不存在：%s' % doc)
        return 1
    lines = read_lines(doc)
    start = ans = -1
    for i, line in enumerate(lines):
        if start < 0 and re.match(r'^##\s*' + re.escape(cfg['section']), line):
            start = i
        elif start >= 0 and re.match(r'^\s*答案\s*[：:]', line):
            ans = i
            break
    if start < 0 or ans < 0:
        print('在 %s 里没找到「## %s」或「答案：」这一行。' % (doc, cfg['label']))
        return 1
    questions = []
    for line in lines[start + 1:ans]:
        if re.match(r'^\s*\d{1,2}\.\s+\S', line):
            questions.append(line.strip())
    if len(questions) != cfg['expect']:
        print('题目数量不符：找到 %d 道，应为 %d 道（检查 %s 的 §%s）'
              % (len(questions), cfg['expect'], doc, cfg['label']))
        return 1
    print('==== %s %s ====' % (cfg['title'], now_text()))
    print('上次成绩：%s ｜ %s' % (last_txt, change_txt))
    print('别急着看 SELFTEST.md 第%s节的答案，先答完。' % cfg['label'])
    if not args.full:
        print('怎么判：第 2、6、8、10 题只要能说出该查哪份文件就算对，那四份本来不含领域细节。')
    else:
        print('本次结构：检索 12 道、更新 4 道（13–16 为时序）、拒答 4 道。')
    print('')
    for q in questions:
        print(q)
    print('')
    if not args.full:
        print('答完后对照 SELFTEST.md 第 9 节末尾的答案，逐条核。')
        print('全对就执行：notes selftest -Record 10/10')
        print('答错就改文件，然后执行：notes selftest -Record 9/10 -Note "第 X 题：..."')
        print('（完整回归：notes selftest -Full）')
    else:
        print('答完后对照 SELFTEST.md 第 10 节末尾的答案，逐条核。')
        print('基线：notes selftest -Full -Record 20/20')
        print('有错：改完文件后 -Full -Record 18/20 -Note "第 X 题：..."')
    return 0


# ---------------------------------------------------------------- snapshot

def cmd_snapshot(args):
    lines = []
    snap_root = BAK / 'snapshots'
    today = date.today()
    today_name = today.strftime('%Y-%m-%d')
    dst = snap_root / today_name
    limit = today - timedelta(days=14)
    pruned = 0
    if snap_root.exists():
        for d in snap_root.iterdir():
            if not d.is_dir() or not re.match(r'^\d{4}-\d{2}-\d{2}$', d.name):
                continue
            try:
                dt = datetime.strptime(d.name, '%Y-%m-%d').date()
            except ValueError:
                continue
            if dt < limit:
                shutil.rmtree(d, ignore_errors=True)
                pruned += 1
    ver_pruned = 0
    if BAK.exists():
        for f in BAK.iterdir():
            if not f.is_file():
                continue
            m = re.match(r'^(\d{4}-\d{2}-\d{2})_', f.name)
            if not m:
                continue
            try:
                dt = datetime.strptime(m.group(1), '%Y-%m-%d').date()
            except ValueError:
                continue
            if dt < limit:
                try:
                    f.unlink()
                    ver_pruned += 1
                except OSError:
                    pass
    if dst.exists() and not args.force:
        count = sum(1 for _ in dst.rglob('*') if _.is_file())
        lines.append('今日快照已存在（%d 个文件），跳过' % count)
        if pruned:
            lines.append('清理：移除 %d 份过期快照' % pruned)
        if ver_pruned:
            lines.append('清理：移除 %d 份过期版本备份' % ver_pruned)
        return lines
    dst.mkdir(parents=True, exist_ok=True)
    for f in ROOT.glob('*.md'):
        if f.is_file():
            shutil.copy2(f, dst / f.name)
    tool_src = ROOT / 'tools'
    if tool_src.is_dir():
        tool_dst = dst / 'tools'
        tool_dst.mkdir(parents=True, exist_ok=True)
        for f in tool_src.iterdir():
            if f.is_file() and (f.suffix in ('.py', '.sh', '.cmd', '.ps1') or f.name == 'notes'):
                shutil.copy2(f, tool_dst / f.name)
    copied = [p for p in dst.rglob('*') if p.is_file()]
    total = sum(p.stat().st_size for p in copied)
    lines.append('写入 %d 个文件（%s B）到 _bak/snapshots/%s'
                 % (len(copied), format(total, ','), today_name))
    if pruned:
        lines.append('清理：移除 %d 份过期快照' % pruned)
    if ver_pruned:
        lines.append('清理：移除 %d 份过期版本备份' % ver_pruned)
    return lines


# ---------------------------------------------------------------- CLI

def build_parser():
    parser = argparse.ArgumentParser(prog='notes', description='YOS 笔记库命令（跨平台）')
    sub = parser.add_subparsers(dest='command')

    p = sub.add_parser('find', help='在全部 md 里搜字面')
    p.add_argument('pattern')
    p.add_argument('-Context', '--context', type=int, default=0)
    p.add_argument('-Title', '--title', action='store_true')
    p.add_argument('-Max', '--max', type=int, default=80)
    p.set_defaults(func=cmd_find)

    p = sub.add_parser('index', help='文件清单 / 标题索引')
    p.add_argument('-Full', '--full', action='store_true')
    p.set_defaults(func=cmd_index)

    p = sub.add_parser('mem', help='记忆追加与查看')
    p.add_argument('-Note', '--note', default=None)
    p.add_argument('-Tag', '--tag', default='一般')
    p.add_argument('-Force', '--force', action='store_true')
    p.add_argument('-Show', '--show', type=int, default=20)
    p.add_argument('-Store', '--store', default=None)
    p.set_defaults(func=cmd_mem)

    p = sub.add_parser('check', help='体积体检 + lint')
    p.add_argument('-NoSnapshot', '--no-snapshot', action='store_true')
    p.set_defaults(func=cmd_check)

    p = sub.add_parser('lint', help='断链 / 缺脚本 / 未来日期')
    p.add_argument('-Max', '--max', type=int, default=40)
    p.set_defaults(func=cmd_lint)

    p = sub.add_parser('selftest', help='出题 / 记分 / 看状态')
    p.add_argument('-Record', '--record', default='')
    p.add_argument('-Note', '--note', default='')
    p.add_argument('-Status', '--status', action='store_true')
    p.add_argument('-Full', '--full', action='store_true')
    p.set_defaults(func=cmd_selftest)

    p = sub.add_parser('snapshot', help='整目录快照')
    p.add_argument('-Force', '--force', action='store_true')
    p.set_defaults(func=cmd_snapshot)

    return parser


HELP = """笔记库命令（Windows / macOS / Linux 通用）

  notes find <关键词> [-Context N] [-Title] [-Max N]   在全部 md 里搜字面
  notes index [-Full]                                 文件清单；-Full 展开标题
  notes mem [-Show N]                                 列出最近 N 条记忆
  notes mem -Note "..." [-Tag 环境] [-Force]          预览 / 写入记忆
  notes check [-NoSnapshot]                           体积体检，随后跑 lint
  notes lint [-Max N]                                 只跑静态检查
  notes selftest [-Full] [-Record N/10] [-Status]     出题 / 记分 / 看状态
  notes snapshot [-Force]                             整目录快照（保留 14 天）

Windows 用 tools\\notes.cmd，macOS/Linux 用 tools/notes；两者参数相同。
"""


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv or argv[0] in ('-h', '--help', 'help'):
        print(HELP)
        return 0
    parser = build_parser()
    args = parser.parse_args(argv)
    if not getattr(args, 'func', None):
        print(HELP)
        return 0
    result = args.func(args)
    if isinstance(result, list):
        for line in result:
            print(line)
        return 0
    return 0 if result is None else int(result)


if __name__ == '__main__':
    sys.exit(main())
