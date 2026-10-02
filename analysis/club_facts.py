"""Hand-curated club facts for the match page's context section.

These are NOT from FotMob or the database. They are stable public facts entered by
hand (founding year, nickname, when the current ground opened, named rivalries).
Check them here; the page labels them as background, not data. Stadium capacity,
attendance, coordinates and every record are computed from the data instead.
"""

# team name as in the teams table -> facts
CLUBS = {
    "Arsenal": {"founded": 1886, "nickname": "The Gunners", "ground_opened": 2006},
    "Aston Villa": {"founded": 1874, "nickname": "The Villans", "ground_opened": 1897},
    "AFC Bournemouth": {"founded": 1899, "nickname": "The Cherries", "ground_opened": 1910},
    "Brentford": {"founded": 1889, "nickname": "The Bees", "ground_opened": 2020},
    "Brighton & Hove Albion": {"founded": 1901, "nickname": "The Seagulls", "ground_opened": 2011},
    "Burnley": {"founded": 1882, "nickname": "The Clarets", "ground_opened": 1883},
    "Chelsea": {"founded": 1905, "nickname": "The Blues", "ground_opened": 1877},
    "Coventry City": {"founded": 1883, "nickname": "The Sky Blues", "ground_opened": 2005},
    "Crystal Palace": {"founded": 1905, "nickname": "The Eagles", "ground_opened": 1924},
    "Everton": {"founded": 1878, "nickname": "The Toffees", "ground_opened": 2025},
    "Fulham": {"founded": 1879, "nickname": "The Cottagers", "ground_opened": 1896},
    "Hull City": {"founded": 1904, "nickname": "The Tigers", "ground_opened": 2002},
    "Ipswich Town": {"founded": 1878, "nickname": "The Tractor Boys", "ground_opened": 1884},
    "Leeds United": {"founded": 1919, "nickname": "The Whites", "ground_opened": 1897},
    "Liverpool": {"founded": 1892, "nickname": "The Reds", "ground_opened": 1884},
    "Manchester City": {"founded": 1880, "nickname": "The Citizens", "ground_opened": 2002},
    "Manchester United": {"founded": 1878, "nickname": "The Red Devils", "ground_opened": 1910},
    "Newcastle United": {"founded": 1892, "nickname": "The Magpies", "ground_opened": 1880},
    "Nottingham Forest": {"founded": 1865, "nickname": "The Tricky Trees", "ground_opened": 1898},
    "Sunderland": {"founded": 1879, "nickname": "The Black Cats", "ground_opened": 1997},
    "Tottenham Hotspur": {"founded": 1882, "nickname": "Spurs", "ground_opened": 2019},
    "West Ham United": {"founded": 1895, "nickname": "The Hammers", "ground_opened": 2012},
    "Wolverhampton Wanderers": {"founded": 1877, "nickname": "Wolves", "ground_opened": 1889},
}

# named rivalries (unordered pairs); anything else between two London clubs is a London derby
DERBIES = {
    frozenset({"Arsenal", "Tottenham Hotspur"}): "the North London derby",
    frozenset({"Liverpool", "Everton"}): "the Merseyside derby",
    frozenset({"Manchester City", "Manchester United"}): "the Manchester derby",
    frozenset({"Newcastle United", "Sunderland"}): "the Tyne–Wear derby",
    frozenset({"Brighton & Hove Albion", "Crystal Palace"}): "the M23 derby",
    frozenset({"Aston Villa", "Wolverhampton Wanderers"}): "a West Midlands derby",
    frozenset({"Chelsea", "Fulham"}): "a West London derby",
    frozenset({"Chelsea", "Brentford"}): "a West London derby",
    frozenset({"Fulham", "Brentford"}): "a West London derby",
    frozenset({"Liverpool", "Manchester United"}): "the North West derby",
    frozenset({"Leeds United", "Manchester United"}): "the Roses rivalry",
    frozenset({"Leeds United", "Hull City"}): "a Yorkshire derby",
}
LONDON = {"Arsenal", "Tottenham Hotspur", "Chelsea", "Fulham", "Brentford", "Crystal Palace", "West Ham United"}


def derby(home_name, away_name):
    named = DERBIES.get(frozenset({home_name, away_name}))
    if named:
        return named
    if home_name in LONDON and away_name in LONDON:
        return "a London derby"
    return None


# Home kit colours (primary, secondary) for the site's club marks. Hand-entered from each
# club's current home kit; the page picks the secondary when two sides would clash.
COLOURS = {
    "AFC Bournemouth": ("#DA291C", "#111111"), "Arsenal": ("#EF0107", "#FFFFFF"),
    "Aston Villa": ("#7B1F45", "#95BFE5"), "Brentford": ("#E30613", "#FFFFFF"),
    "Brighton & Hove Albion": ("#0057B8", "#FFFFFF"), "Burnley": ("#6C1D45", "#99D6EA"),
    "Chelsea": ("#034694", "#FFFFFF"), "Coventry City": ("#59CBE8", "#FFFFFF"),
    "Crystal Palace": ("#1B458F", "#C4122E"), "Everton": ("#003399", "#FFFFFF"),
    "Fulham": ("#FFFFFF", "#111111"), "Hull City": ("#F5A12D", "#111111"),
    "Ipswich Town": ("#3A64A3", "#FFFFFF"), "Leeds United": ("#FFFFFF", "#1D428A"),
    "Leicester City": ("#003090", "#FDBE11"), "Liverpool": ("#C8102E", "#FFFFFF"),
    "Luton Town": ("#F78F1E", "#002D62"), "Manchester City": ("#6CABDD", "#1C2C5B"),
    "Manchester United": ("#DA291C", "#FBE122"), "Newcastle United": ("#241F20", "#FFFFFF"),
    "Norwich City": ("#FFF200", "#00A650"), "Nottingham Forest": ("#DD0000", "#FFFFFF"),
    "Sheffield United": ("#EE2737", "#FFFFFF"), "Southampton": ("#D71920", "#FFFFFF"),
    "Sunderland": ("#EB172B", "#FFFFFF"), "Tottenham Hotspur": ("#FFFFFF", "#132257"),
    "Watford": ("#FBEE23", "#ED2127"), "West Ham United": ("#7A263A", "#1BB1E7"),
    "Wolverhampton Wanderers": ("#FDB913", "#231F20"),
}
