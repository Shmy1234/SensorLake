from setuptools import setup
from setuptools.dist import Distribution


class BinaryDistribution(Distribution):
    def has_ext_modules(self) -> bool:
        return True


setup(
    distclass=BinaryDistribution,
    package_data={"sensorlake": ["py.typed", "bin/*", "THIRD_PARTY.txt", "USAGE.md"]},
)
