import os
import stat
import tempfile
import getpass
from datetime import datetime, timezone

PREFIX = 'cloudblogger-marker-'


def describe(folder):
    found = []
    for name in sorted(os.listdir(folder)):
        if not name.startswith(PREFIX):
            continue
        path = os.path.join(folder, name)
        st = os.stat(path)
        entry = {'file': name, 'ownerUid': st.st_uid, 'mode': stat.filemode(st.st_mode)}
        try:
            with open(path) as f:
                entry['content'] = f.read()
        except OSError as e:
            entry['content'] = type(e).__name__
        found.append(entry)
    return found


def handler(context, inputs):
    label = inputs.get('runLabel') or 'run'
    tmp = tempfile.gettempdir()
    cwd = os.getcwd()
    result = {
        'user': getpass.getuser(),
        'uid': os.getuid(),
        'workingDirectory': cwd,
        'tmpMode': stat.filemode(os.stat(tmp).st_mode),
        'foundInTmp': describe(tmp),
        'foundInWorkingDirectory': describe(cwd)
    }
    stamp = label + ' at ' + datetime.now(timezone.utc).isoformat()
    for folder in (tmp, cwd):
        with open(os.path.join(folder, PREFIX + label + '.txt'), 'w') as f:
            f.write(stamp)
    return result
