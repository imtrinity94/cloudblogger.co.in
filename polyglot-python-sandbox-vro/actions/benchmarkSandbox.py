import os
import time
import tempfile
from multiprocessing import Pool


def cpu_work(n):
    total = 0
    for i in range(n):
        total += i * i
    return total


def bounded(value, default, maximum):
    try:
        value = int(value)
    except (TypeError, ValueError):
        return default
    return max(1, min(value, maximum))


def handler(context, inputs):
    procs = bounded(inputs.get('processes'), 4, 8)
    mem_mb = bounded(inputs.get('memoryMb'), 256, 1024)
    disk_mb = bounded(inputs.get('diskMb'), 100, 512)
    loops = 5000000

    start = time.perf_counter()
    cpu_work(loops)
    single = time.perf_counter() - start

    start = time.perf_counter()
    with Pool(procs) as pool:
        pool.map(cpu_work, [loops] * procs)
    parallel = time.perf_counter() - start

    start = time.perf_counter()
    block = bytearray(mem_mb * 1024 * 1024)
    for i in range(0, len(block), 4096):
        block[i] = 1
    mem_seconds = time.perf_counter() - start
    del block

    chunk = os.urandom(1024 * 1024)
    with tempfile.TemporaryDirectory(prefix='cb-bench-') as work:
        path = os.path.join(work, 'bench.bin')
        start = time.perf_counter()
        with open(path, 'wb') as f:
            for _ in range(disk_mb):
                f.write(chunk)
            f.flush()
            os.fsync(f.fileno())
        write_seconds = time.perf_counter() - start
        start = time.perf_counter()
        with open(path, 'rb') as f:
            while f.read(1024 * 1024):
                pass
        read_seconds = time.perf_counter() - start

    return {
        'cpuSingleSeconds': round(single, 2),
        'cpuParallelSeconds': round(parallel, 2),
        'cpuProcesses': procs,
        'cpuSpeedup': round(single * procs / parallel, 1),
        'memoryMb': mem_mb,
        'memoryTouchSeconds': round(mem_seconds, 2),
        'diskMb': disk_mb,
        'diskWriteMbPerSec': round(disk_mb / write_seconds),
        'diskReadMbPerSec': round(disk_mb / read_seconds)
    }
