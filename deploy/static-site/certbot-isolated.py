"""Use only Ubuntu's certbot dependencies, ignoring unrelated Python installs."""
import sys

sys.path.append('/usr/lib/python3/dist-packages')
from certbot.main import main

raise SystemExit(main())
