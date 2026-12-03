import os
import sys
import socket
import shutil
import tempfile
import getpass


def read_first_line(path):
    try:
        with open(path) as f:
            return f.readline().strip()
    except Exception as e:
        return type(e).__name__


def handler(context, inputs):
    tmp = tempfile.gettempdir()
    usage = shutil.disk_usage(tmp)
    probes = {}
    for path in ['/var/run/vco', '/etc/photon-release', '/opt/vmware', '/data/vco']:
        probes[path] = 'exists' if os.path.exists(path) else 'not found'
    return {
        'python': sys.version.split(' ')[0],
        'user': getpass.getuser(),
        'uid': os.getuid(),
        'hostname': socket.gethostname(),
        'workingDirectory': os.getcwd(),
        'workingDirectoryFiles': sorted(os.listdir(os.getcwd())),
        'tempDirectory': tmp,
        'tempFreeMb': usage.free // (1024 * 1024),
        'cpuCount': os.cpu_count(),
        'memoryLimit': read_first_line('/sys/fs/cgroup/memory.max'),
        'osRelease': read_first_line('/etc/os-release'),
        'hostPaths': probes
    }
