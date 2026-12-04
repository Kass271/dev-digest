import runpy, pathlib
here = pathlib.Path(__file__).resolve().parent
runpy.run_path(str(here.parent.parent / "noisy-client-refactor/files/setup.py"))
runpy.run_path(str(here.parent.parent / "log-line-on-debt/files/setup.py"))
