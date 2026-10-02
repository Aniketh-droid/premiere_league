# SQL questions

Eighteen questions asked directly of `data/epl.db` (six Premier League seasons, 2021/22 on, from FotMob).
Each file is one question. The first line says what it answers.

```
python queries/run.py          # run all of them
python queries/run.py 05 10    # run some of them
```

| # | Question | Uses |
|---|---|---|
| 01 | Who scores most above their xG | aggregation, HAVING |
| 02 | Which clubs' goals differ most from their chances | UNION ALL to turn home/away into one row per side |
| 03 | High possession, low threat | ratio of averages |
| 04 | Chance creators per 90 | per-90 rates |
| 05 | Biggest rise in rating, last 10 games vs the 10 before | window function (ROW_NUMBER) |
| 06 | Home advantage by season | boolean averages |
| 07 | Who scores late | conditional sums |
| 08 | Comebacks from behind at half-time | derived score states |
| 09 | Set-piece reliance | CASE inside aggregates |
| 10 | The new-manager bounce | LAG, correlated subqueries |
| 11 | Referees' cards per game | LEFT JOIN, COUNT DISTINCT |
| 12 | What the first goal is worth | window function to find the opener |
| 13 | Goals from substitutes | join on player and time |
| 14 | Points per game by formation | CTE |
| 15 | When goals come | bucketing |
| 16 | Shot quality by club | filtering penalties |
| 17 | Promoted sides | self-join across seasons |
| 18 | Clean sheets | ranking seasons |
