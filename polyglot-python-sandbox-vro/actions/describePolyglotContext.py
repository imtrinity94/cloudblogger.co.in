def handler(context, inputs):
    safe = (str, int, float, bool, list, dict, type(None))
    keys = {}
    for key in sorted(context.keys()):
        value = context[key]
        kind = type(value).__name__
        keys[key] = kind + ('' if isinstance(value, safe) else ' (not serialisable)')
    return {'contextKeys': keys}
