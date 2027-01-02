import logging
import queue
import sys
import threading
import time
from dataclasses import asdict, dataclass
from typing import Literal

import RPi.GPIO as GPIO
import socketio
from pydantic import ValidationError

sys.path.append("/home/aems/AEMS/Server")  # Add Server to sys.path if needed
from custom_logging import setup_logging

from config import TimerSettings
from tm1637 import TM1637Decimal

setup_logging(json_logs=True, log_level="INFO", log_name="timer")
# GPIO setup
GPIO.setmode(GPIO.BCM)

# GPIO pin assignments
PIN_INPUT_START = 4
PIN_INPUT_CANCEL = 5
PIN_BUZZER = 15
PIN_RUNNING_LIGHT = 14
PIN_READY_LIGHT = 6
PIN_MODE_SWITCH = 16  # Use any available GPIO pin
PIN_MANUAL_BUZZ = 18
GPIO.setup(PIN_MODE_SWITCH, GPIO.IN, pull_up_down=GPIO.PUD_UP)
GPIO.setup(PIN_INPUT_START, GPIO.IN, pull_up_down=GPIO.PUD_DOWN)
GPIO.setup(PIN_INPUT_CANCEL, GPIO.IN, pull_up_down=GPIO.PUD_DOWN)
GPIO.setup(PIN_MANUAL_BUZZ, GPIO.IN, pull_up_down=GPIO.PUD_DOWN)
GPIO.setup(PIN_BUZZER, GPIO.OUT)
GPIO.output(PIN_BUZZER, GPIO.LOW)

GPIO.setup(PIN_READY_LIGHT, GPIO.OUT)
GPIO.output(PIN_READY_LIGHT, GPIO.HIGH)

GPIO.setup(PIN_RUNNING_LIGHT, GPIO.OUT)
GPIO.output(PIN_RUNNING_LIGHT, GPIO.LOW)

CLK = 8
DIO = 7


SLEEP_INTERVAL = 0.05

float_time = 45
squirt_time = 60
timer_buzzing = False


def get_total_duration() -> int:
    """Return total timer duration based on mode switch state."""
    if GPIO.input(PIN_MODE_SWITCH) == GPIO.HIGH:
        return squirt_time
    else:
        return float_time


# In your timer_task or start_timer, use:
total_duration = get_total_duration()
end_warning_buzz_time = 10


def swap(segs: bytearray) -> bytearray:
    length = len(segs)
    if length == 4 or length == 5:
        segs.extend(bytearray([0] * (6 - length)))
    segs[0], segs[2] = segs[2], segs[0]
    if length >= 4:
        segs[3], segs[5] = segs[5], segs[3]
    return segs


tm = TM1637Decimal(clk=CLK, dio=DIO)
tm.write(swap(tm.encode_string("READY")))


def load_timer_settings() -> tuple[bool, str, str]:
    """Load Timer config, degrading to WebSocket-disabled on an invalid value.

    An invalid value never stops the GPIO-driven countdown/buzzer, which have
    no dependency on Socket.IO connectivity.
    """
    try:
        settings = TimerSettings()
    except ValidationError:
        logging.exception(
            "Invalid timer configuration - disabling WebSocket connectivity so "
            "the countdown timer and buzzer keep working"
        )
        default_url = TimerSettings.model_fields["socketio_url"].default
        default_path = TimerSettings.model_fields["socketio_path"].default
        return False, str(default_url), default_path
    return settings.enable_websocket, str(settings.socketio_url), settings.socketio_path


# Server configuration - change this to match your server address.
# In production, port 81 is the nginx reverse proxy that serves the full stack.
# In development, use http://localhost:8000 (the uvicorn server directly).
# Default Socket.IO path assumes direct uvicorn (`/socket.io/`); when using nginx
# that strips `/api`, set SOCKETIO_PATH=/api/socket.io/ in the environment.
ENABLE_WEBSOCKET, SIO_SERVER_URL, SIO_PATH = load_timer_settings()

# Timer and threading variables
timer_thread = None
timer_running = False
socketio_thread = None
# Thread-safe queue for Socket.IO messages
message_queue: queue.Queue = queue.Queue()
socketio_running = True  # Flag to control the Socket.IO thread

StatusLiteral = Literal["running", "finished", "cancelled"]


def update_buzzer(*, manual_buzz: bool, timer_buzz: bool) -> None:
    """Set buzzer state based on manual button and timer."""
    if manual_buzz or timer_buzz:
        GPIO.output(PIN_BUZZER, GPIO.HIGH)
    else:
        GPIO.output(PIN_BUZZER, GPIO.LOW)


def get_short_status(status: StatusLiteral) -> str:
    """Returns a three-letter abbreviation for the given status."""
    status_map = {
        "running": "RUN",
        "finished": "FIN",
        "cancelled": "CAN",
    }
    return status_map.get(status, "UNK")  # "UNK" for unknown statuses


@dataclass(order=True)
class QueueItem:
    status: StatusLiteral
    time_remaining: int


def _take_latest_message() -> QueueItem | None:
    """Drain the queue and return only the newest item, discarding stale ones."""
    latest: QueueItem | None = None
    while True:
        try:
            latest = message_queue.get(block=False)
        except queue.Empty:
            return latest
        message_queue.task_done()


def process_message_queue_sync(sio_client: socketio.SimpleClient) -> None:
    """Send the newest pending timer state; older queued states are dropped.

    Only the latest state matters, so a backlog built up while disconnected is
    not replayed after reconnecting.
    """
    message = _take_latest_message()
    if message is None:
        return
    try:
        sio_client.emit("timer", asdict(message))
    except Exception:
        logging.exception("Error processing item from queue - Message: %s", message)
        message_queue.put(message)
        raise


def run_socketio_loop() -> None:
    """Main Socket.IO communication loop with automatic reconnection."""
    global socketio_running

    while socketio_running:
        connection_start = time.time()
        try:
            with socketio.SimpleClient() as sio_client:
                sio_client.connect(
                    SIO_SERVER_URL,
                    namespace="/timer",
                    socketio_path=SIO_PATH,
                    wait_timeout=10,
                    transports=["websocket"],
                )
                logging.info(
                    "Connected to Socket.IO server at %s (namespace=/timer)",
                    SIO_SERVER_URL,
                )

                while socketio_running and sio_client.connected:
                    try:
                        process_message_queue_sync(sio_client)
                        time.sleep(SLEEP_INTERVAL)
                    except Exception:
                        logging.exception(
                            "Error in message processing loop after %d seconds",
                            int(time.time() - connection_start),
                        )
                        raise

        except Exception:
            logging.exception(
                "Socket.IO connection error after %d seconds",
                int(time.time() - connection_start),
            )
            time.sleep(2)


def socketio_worker() -> None:
    """Worker thread that maintains a Socket.IO connection and sends messages."""
    logging.info("Starting Socket.IO communication thread")
    run_socketio_loop()


def start_socketio_thread() -> None:
    """Start the Socket.IO communication thread."""
    global socketio_thread, socketio_running

    if socketio_thread is None or not socketio_thread.is_alive():
        socketio_running = True
        socketio_thread = threading.Thread(target=socketio_worker, daemon=True)
        socketio_thread.start()


def send_timer_update(
    status: StatusLiteral, time_remaining: float | None = None
) -> None:
    """
    Queue a timer status update to be sent by the Socket.IO thread.
    Non-blocking and safe to call from the timer thread.

    Args:
        status (str): Status of the timer ("running", "finished", "cancelled")
        time_remaining (float, optional): Remaining time in seconds
    """
    # Skip if Socket.IO functionality is disabled
    display_time = int(time_remaining) if time_remaining is not None else 0
    tm.write(swap(tm.encode_string(f"{get_short_status(status)}-{display_time:02}")))
    if not ENABLE_WEBSOCKET:
        return

    try:
        payload = QueueItem(
            status=status, time_remaining=int(time_remaining) if time_remaining else 0
        )

        message_queue.put(payload)
    except Exception as e:
        logging.info("Error queuing timer update: %s", e)


def set_running_light_on() -> None:
    GPIO.output(PIN_RUNNING_LIGHT, GPIO.HIGH)


def set_running_light_off() -> None:
    GPIO.output(PIN_RUNNING_LIGHT, GPIO.LOW)


def buzz(duration: float = 1.0) -> None:
    global timer_buzzing
    timer_buzzing = True

    time.sleep(duration)
    timer_buzzing = False


def double_buzz(duration: float = 0.33, gap: float = 0.33) -> None:
    buzz(duration=duration)
    time.sleep(gap)
    buzz(duration=duration)


# Timer phase management functions
def run_timer_phase(
    duration: float, elapsed_time: float, last_whole_second: int, total_duration: float
) -> tuple[float, int, bool]:
    """
    Run a single phase of the timer

    Args:
        duration: Length of this phase in seconds
        elapsed_time: Current elapsed time since timer started
        last_whole_second: Last whole second that was announced
        total_duration: Total duration of all timer phases combined

    Returns:
        tuple: (updated elapsed_time, updated last_whole_second, whether phase completed)
    """
    global timer_running
    send_timer_update("running", round(total_duration - elapsed_time))
    phase_elapsed = 0
    while timer_running and phase_elapsed < duration:
        time.sleep(SLEEP_INTERVAL)  # Short sleep interval
        phase_elapsed += SLEEP_INTERVAL
        elapsed_time += SLEEP_INTERVAL

        # Send update on each whole second
        current_second = int(elapsed_time)
        if current_second > last_whole_second:
            last_whole_second = current_second
            time_remaining = total_duration - elapsed_time
            send_timer_update("running", round(time_remaining))

    # Return if we completed normally or were cancelled
    return elapsed_time, last_whole_second, timer_running


def timer_task() -> None:
    """Timer task function that runs in its own thread"""
    global timer_running

    # Setup initial timer state
    set_running_light_on()
    elapsed_time = 0
    last_whole_second = 0

    # Timer phase durations

    sec10_buzz_duration = 0.33
    second_phase_duration = (
        end_warning_buzz_time - sec10_buzz_duration
    )  # Second phase duration

    first_phase_duration = (
        get_total_duration() - end_warning_buzz_time
    )  # First phase duration
    total_duration = round(
        first_phase_duration + second_phase_duration + sec10_buzz_duration
    )
    # Run first phase
    elapsed_time, last_whole_second, phase1_completed = run_timer_phase(
        first_phase_duration, elapsed_time, last_whole_second, total_duration
    )

    # Signal end of first phase if not cancelled
    if phase1_completed:
        buzz(duration=sec10_buzz_duration)
        elapsed_time = (
            elapsed_time + sec10_buzz_duration
        )  # Update time for buzz duration
        # Run second phase
        elapsed_time, last_whole_second, phase2_completed = run_timer_phase(
            second_phase_duration, elapsed_time, last_whole_second, total_duration
        )

        # Signal end of second phase if not cancelled
        if phase2_completed:
            # Notify when timer finishes
            send_timer_update("finished", 0)
            double_buzz()

    # Clean up timer state
    set_running_light_off()
    timer_running = False  # Reset the state


def start_timer() -> None:
    """Start the timer if it's not already running"""
    global timer_thread, timer_running

    if timer_running:  # Don't start a new timer if one is already running
        return

    timer_running = True

    # Start timer thread
    timer_thread = threading.Thread(target=timer_task)
    timer_thread.start()


def cancel_timer() -> None:
    """Cancel a running timer if one is active"""
    global timer_running
    if timer_running:
        timer_running = False  # Set flag to cancel any running timer
        set_running_light_off()
        # Notify when timer is cancelled
        send_timer_update("cancelled", 0)


# Main program loop
if __name__ == "__main__":
    try:
        # Start the Socket.IO communication thread if enabled
        if ENABLE_WEBSOCKET:
            logging.info(
                "Socket.IO functionality is ENABLED - connecting to %s", SIO_SERVER_URL
            )
            start_socketio_thread()
        else:
            logging.info(
                "Socket.IO functionality is DISABLED - timer will run in standalone mode"
            )

        while True:
            # Check if the start pin is HIGH
            if GPIO.input(PIN_INPUT_START) == GPIO.HIGH:
                start_timer()

            # Check if the cancel pin is HIGH
            if GPIO.input(PIN_INPUT_CANCEL) == GPIO.HIGH:
                cancel_timer()
            manual_buzz = GPIO.input(PIN_MANUAL_BUZZ) == GPIO.HIGH
            update_buzzer(manual_buzz=manual_buzz, timer_buzz=timer_buzzing)
            time.sleep(SLEEP_INTERVAL)  # Avoid busy waiting

    except KeyboardInterrupt:
        logging.info("Exiting program")

    finally:
        # Signal the Socket.IO thread to stop if it was started
        if ENABLE_WEBSOCKET:
            socketio_running = False
            if socketio_thread and socketio_thread.is_alive():
                # Wait for the thread to finish
                socketio_thread.join(timeout=1.0)

        GPIO.cleanup()
        logging.info("GPIO cleanup complete. Exiting.")
