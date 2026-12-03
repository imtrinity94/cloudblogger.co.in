import json
import getpass
from datetime import datetime, timezone


def handler(context, inputs):
    raw = inputs.get('previousState') or ''
    state = json.loads(raw) if raw.strip() else {'runCount': 0, 'history': []}
    state['runCount'] += 1
    state['history'].append({
        'run': state['runCount'],
        'runner': getpass.getuser(),
        'at': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    })
    state['history'] = state['history'][-5:]
    return json.dumps(state)
