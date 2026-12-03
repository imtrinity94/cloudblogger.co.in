import os
import sys
import shutil
import subprocess
import tempfile

SHELL_SCRIPT = '''#!/bin/sh
echo "Hello from $(id -un) in $(pwd)"
echo "Kernel: $(uname -r)"
exit 3
'''

PY_SCRIPT = '''import platform
print('Child Python ' + platform.python_version())
'''


def run(cmd, cwd):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=30)
    return {'exitCode': p.returncode, 'stdout': p.stdout.strip(), 'stderr': p.stderr.strip()}


def handler(context, inputs):
    shells = {}
    for name in ['sh', 'bash', 'pwsh', 'curl', 'tar', 'git']:
        shells[name] = shutil.which(name) or 'not found'
    with tempfile.TemporaryDirectory(prefix='cb-') as work:
        sh_path = os.path.join(work, 'hello.sh')
        with open(sh_path, 'w') as f:
            f.write(SHELL_SCRIPT)
        os.chmod(sh_path, 0o700)
        py_path = os.path.join(work, 'child.py')
        with open(py_path, 'w') as f:
            f.write(PY_SCRIPT)
        result = {
            'workDirectory': work,
            'tools': shells,
            'shellScript': run([sh_path], work),
            'pythonScript': run([sys.executable, py_path], work)
        }
    result['workDirectoryRemoved'] = not os.path.exists(work)
    return result
