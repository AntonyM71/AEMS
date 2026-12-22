# AEMS

Language for running a freestyle kayaking competition: who competes, how attempts are judged, and how a score is produced.

## Language

### Competition structure

**Competition**:
A named competition at a venue, such as the May Freestyle Competition. Holds Events and Heats.
_Avoid_: Tournament, meet

**Event**:
A category athletes compete in within a Competition, such as K1 Men. Holds Phases.
_Avoid_: Category, division, class (the rulebook's word)

**Phase**:
A stage of an Event, such as qualifying or the final. Sets how many Runs each athlete gets, how many Judges score them, and which scoresheet applies.
_Avoid_: Round, stage

**Heat**:
A named collection of a Competition's Runs, such as "Final". It belongs to the Competition, not to an Event or Phase. Often it matches one Phase, but it can hold athletes from several Events or Phases. The rulebook's "Heats" phase is a Phase, not a Heat.
_Avoid_: Session, group, round, heat number

**Mixed Heat**:
A Heat holding athletes from more than one Event. Some Competitions run Heats by Event, others mix them.

**Heat Entry**:
One Athlete's place in one Heat for one Phase. It is how Heats and Phases connect.
_Avoid_: Athlete heat, slot

**Athlete**:
A competitor, identified at the Competition by a bib.
_Avoid_: Competitor

### Judging

**Run**:
One athlete's single attempt within a heat, which the judges score.
_Avoid_: Attempt, ride, go

**Judge**:
A person who watches a run and decides what it scores. Judges do not use the system directly; a Scribe enters what they say.
_Avoid_: Scorer

**Scribe**:
The person who enters one Judge's calls into the system, one Scribe per Judge.
_Avoid_: Judge (when you mean the person at the screen)

**Head Judge**:
The person who oversees the Judges and moderates them. Uses a live view of every Judge's scoring to spot differences between Judges and check each one is intentional, not a slip.
_Avoid_: Chief judge, moderator

**Depth**:
How far under water a squirt Athlete went in a Run, as a Judge reads it on the rulebook scale from "full boat under" to "head under". Squirt events only.

**Mystery Multiplier**:
The factor from 1.0 to 2.0 that a Judge's Depth gives. It scales that Judge's total before the Judges are averaged. Squirt events only.

**Mystery**:
The squirt move also called Mush, scored by time held rather than by tap. Its exits (Mystery Exit 1–3) are separate moves.
_Avoid_: Mush (as a separate move)

**Locked Run**:
A run the Head Judge has locked, so Scribes can no longer enter or change scores for it. Only the Head Judge can lock or unlock a run.

**Did Not Start (DNS)**:
A Run the Head Judge has marked as not taken. It scores zero whatever else was entered. A Run with no recorded status is not DNS.

### Moves and scoresheets

**Scoresheet**:
The list of Moves and Bonuses, with their point values, that a Phase's Runs are scored against. Each Phase uses one. A squirt Scoresheet also switches on the Mystery Multiplier.
_Avoid_: Score card

**Move**:
A named trick on a Scoresheet, worth a set number of points. Its value depends on its Direction, and a timed Move is worth points per second.
_Avoid_: Trick, available move

**Bonus**:
Extra points a Scoresheet allows on a particular Move, such as Clean or Air.
_Avoid_: Modifier

**Bonus Type**:
A Bonus's name across a whole Scoresheet, such as Huge. It appears as one column in the scoresheet builder and as one Bonus on each Move that offers it.
_Avoid_: Bonus column

**Includes**:
A Bonus Type that is a superset of another: scoring it also scores the other, on each Move that offers that one for points. Huge includes Air. Both count in full, and the included Bonus can still be removed on its own.
_Avoid_: Implies, parent bonus

**Mutually Exclusive Bonuses**:
Two Bonus Types that cannot both be scored on one Scored Move, such as Clean and SuperClean. Scoring one removes the other.
_Avoid_: Excludes (in prose; it is the builder's label)

**Direction**:
The way a Move was performed: left, right, front, back, or single for a Move that has only one way to perform it. It decides which of the Move's two point values applies.

**Scored Move**:
One Judge's record that an Athlete performed a Move, in a Direction, during a Run. The same Move and Direction scored twice by one Judge in a Run counts once.
_Avoid_: Move (when you mean the record, not the Scoresheet entry)

**Scored Bonus**:
One Judge's record that a Bonus was earned on a Scored Move. The same Bonus on the same Move counts once.
_Avoid_: Bonus (when you mean the record)

**Timed Move Instance**:
A Scored Move of a timed move (such as Mystery) that records how many seconds it was held. Only the best two in a Run count.
_Avoid_: Hold, timed instance

### Scoring

**Judge Total**:
One Judge's score for a Run: their scored moves and bonuses summed, then multiplied by their Mystery Multiplier in squirt.

**Run Score**:
The mean of the Judges' totals for a Run.
_Avoid_: Run total

**Total Score**:
An Athlete's score for a Phase: the sum of their best Run Scores, using as many Runs as the Phase counts.
_Avoid_: Final score

### Ranking

**Rank**:
An Athlete's position in a Phase, ordered by Total Score, highest first. An Athlete whose every Run is DNS has no Rank.

**Tie-break**:
The way Athletes with equal Total Scores are ordered: highest Run Score first, then the next highest, and so on, then Highest Scoring Move.

**Highest Scoring Move**:
The single move, with its bonuses, that scored most in any of an Athlete's Runs in a Phase. The last Tie-break criterion.

**Fully Tied**:
Athletes still equal after every Tie-break criterion. They share the same Rank.

**Invalid Run**:
A Run number beyond how many Runs the Athlete has. A Scribe cannot score it.

**Progression**:
Choosing which Athletes advance from one Phase to the next. Organisers do this by hand; the system only supplies Ranks. A tie for the last places is settled with extra Runs, and if the Athletes are still tied they all advance.
