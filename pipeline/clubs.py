"""The 30 MLB clubs, keyed by MLB team id. Abbreviations also form page addresses."""
from __future__ import annotations

from typing import NamedTuple


class ClubIdentity(NamedTuple):
    abbreviation: str
    nickname: str
    division: str


CLUBS = {
    110: ClubIdentity("BAL", "Orioles", "AL East"),
    111: ClubIdentity("BOS", "Red Sox", "AL East"),
    147: ClubIdentity("NYY", "Yankees", "AL East"),
    139: ClubIdentity("TB", "Rays", "AL East"),
    141: ClubIdentity("TOR", "Blue Jays", "AL East"),
    145: ClubIdentity("CWS", "White Sox", "AL Central"),
    114: ClubIdentity("CLE", "Guardians", "AL Central"),
    116: ClubIdentity("DET", "Tigers", "AL Central"),
    118: ClubIdentity("KC", "Royals", "AL Central"),
    142: ClubIdentity("MIN", "Twins", "AL Central"),
    133: ClubIdentity("ATH", "Athletics", "AL West"),
    117: ClubIdentity("HOU", "Astros", "AL West"),
    108: ClubIdentity("LAA", "Angels", "AL West"),
    136: ClubIdentity("SEA", "Mariners", "AL West"),
    140: ClubIdentity("TEX", "Rangers", "AL West"),
    144: ClubIdentity("ATL", "Braves", "NL East"),
    146: ClubIdentity("MIA", "Marlins", "NL East"),
    121: ClubIdentity("NYM", "Mets", "NL East"),
    143: ClubIdentity("PHI", "Phillies", "NL East"),
    120: ClubIdentity("WSH", "Nationals", "NL East"),
    112: ClubIdentity("CHC", "Cubs", "NL Central"),
    113: ClubIdentity("CIN", "Reds", "NL Central"),
    158: ClubIdentity("MIL", "Brewers", "NL Central"),
    134: ClubIdentity("PIT", "Pirates", "NL Central"),
    138: ClubIdentity("STL", "Cardinals", "NL Central"),
    109: ClubIdentity("ARI", "Diamondbacks", "NL West"),
    115: ClubIdentity("COL", "Rockies", "NL West"),
    119: ClubIdentity("LAD", "Dodgers", "NL West"),
    135: ClubIdentity("SD", "Padres", "NL West"),
    137: ClubIdentity("SF", "Giants", "NL West"),
}
