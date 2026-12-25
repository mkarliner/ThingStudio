# SPDX-License-Identifier: Apache-2.0
# device-runtime/test/test_threadsafe_event.py
#
# The vendored ThreadSafeEvent with our patch: cancelling its only waiter must leave no task behind (it leaked one per
# inject or interrupt node on every redeploy, 2026-12-25), and must not lose a set() or strand another waiter.

import asyncio
import gc

import minitest

minitest.add_src_to_path()

import sys

sys.path.insert(0, sys.path[0] + "/vendor/threadsafe_event")

from threadsafe_event import ThreadSafeEvent


async def _cancelled_waiter(evt):
    task = asyncio.create_task(evt.wait())
    await asyncio.sleep_ms(5)
    task.cancel()
    await asyncio.sleep_ms(5)


def test_cancelling_the_only_waiter_leaves_nothing_behind():
    async def run():
        for _ in range(5):
            await _cancelled_waiter(ThreadSafeEvent())
        gc.collect()
        before = gc.mem_alloc()
        for _ in range(50):
            await _cancelled_waiter(ThreadSafeEvent())
        gc.collect()
        grew = gc.mem_alloc() - before
        assert grew < 2000, "50 cancelled waiters left %d bytes behind" % grew

    asyncio.run(run())


def test_the_event_works_again_after_its_waiter_is_cancelled():
    async def run():
        evt = ThreadSafeEvent()
        await _cancelled_waiter(evt)
        task = asyncio.create_task(evt.wait())
        await asyncio.sleep_ms(5)
        evt.set()
        await asyncio.wait_for(task, 1)

    asyncio.run(run())


def test_a_set_between_cancel_and_the_next_wait_is_not_lost():
    async def run():
        evt = ThreadSafeEvent()
        await _cancelled_waiter(evt)
        evt.set()
        await asyncio.wait_for(evt.wait(), 1)

    asyncio.run(run())


def test_cancelling_the_first_of_two_waiters_does_not_strand_the_second():
    async def run():
        evt = ThreadSafeEvent()
        first = asyncio.create_task(evt.wait())
        second = asyncio.create_task(evt.wait())
        await asyncio.sleep_ms(5)
        first.cancel()
        await asyncio.sleep_ms(5)
        evt.set()
        await asyncio.wait_for(second, 1)

    asyncio.run(run())


minitest.run([
    test_cancelling_the_only_waiter_leaves_nothing_behind,
    test_the_event_works_again_after_its_waiter_is_cancelled,
    test_a_set_between_cancel_and_the_next_wait_is_not_lost,
    test_cancelling_the_first_of_two_waiters_does_not_strand_the_second,
])
