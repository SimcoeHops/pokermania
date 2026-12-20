/* PokerMania Big Two: the cast and everything they say. No DOM.
   Each opponent has a personality (how they play) and a voice (what they say). Tokens: {n} cards left, {w} winner's name, {who} the player being talked about, {card} a card.
   Lines are picked at random, never the same one twice in a row, and an opponent falls back to the shared pool for anything they have no line for. */
(function (root) {
  'use strict';
  const BT = root.BT = root.BT || {};

  /* ---------- the opponents ---------- */
  const CAST = [
    { id: 'mei', name: 'Mei', tag: 'Thinking Regular', from: 'Vancouver, BC', skill: 0.9, bold: 0.4, patience: 0.6,
      L: {
        deal: ['I counted the 2s while you were shuffling. Out of habit.', 'Four players, thirteen cards each. Statistically, somebody is about to be disappointed.', 'Good luck. That is not a threat. It is a statistic.'],
        lead: ['I will start small. I always start small.', 'Pair, because I like to ease into my dominance.', 'A little something to see who flinches.'],
        pass: ['Pass. Not because I cannot. Because I will not.', 'Passing. File that under “mysterious.”', 'No thanks. Save your pairs for someone less patient.'],
        two: ['The big two, to the surprise of nobody who can count.', 'Meet my friend, the two.', 'Twos are just aces that went to the gym.'],
        big: ['Five cards, one turn. Efficient.', 'That is what we call “a good partition.”', 'See, this is why I do not panic at thirteen cards.'],
        quad: ['Four of a kind. I am as shocked as you are. I am not shocked.'],
        last2: ['Two cards. Please stop making eye contact.', 'Two left. Things are about to get quiet.'],
        last1: ['One card. Nobody breathe on it.', 'One. I know what you are holding. Do you know what I am holding? No.'],
        win: ['And that is the game. Thank you for your cards.', 'Out. I did say it was a statistic.', 'Good game, everybody. Especially me.'],
        lose: ['{w} wins. I will pretend that was my plan.', 'Fine. {w}, enjoy it. It will not happen again.', 'Congratulations, {w}. I have updated my model.'],
        stuck: ['That is a lot of cards left. I am… recalculating.', 'I am going to blame the shuffle. It deserves it.'],
        beaten: ['You played that like you had been planning it. Nice.', 'Oh, you are good. That is irritating.'],
        youBig: ['Hm. Okay. That is a real hand.', 'Show-off. A very correct show-off.'],
        youLast1: ['One card? I will be dropping the highest thing I can find, thanks.', 'You are on one. I was not nervous before.'],
        youWin: ['You win. I am furious in a very polite way.', 'Well played. I mean it. I hate it. But I mean it.'],
        youStuck: ['That is a lot of cards. I am genuinely sorry. (I am not.)', 'You will want to sit down for the bill.'],
        idle: ['Take your time. I am only mildly ageing.']
      } },
    { id: 'hank', name: 'Hank', tag: 'Stubborn Rock', from: 'Amarillo, TX', skill: 0.6, bold: 0.5, patience: 0.2,
      L: {
        deal: ['Back home we played this with six decks and a grudge.', 'Deal ’em. I am not afraid of a bad hand. I am afraid of a long one.', 'Let us go. The coffee is getting cold and so am I.'],
        lead: ['Here is a card. You are welcome.', 'Leading. Because I said I would.', 'Starting small. Finishing big. Like a good brisket.'],
        pass: ['Pass. Which I hate. Which you can tell.', 'I am not passing. I am… repositioning. Pass.', 'Pass. Do not read into it.'],
        two: ['There is the big two. Hold your hats.', 'I have been saving this since breakfast.', 'A two. Like a tiny, mean elephant.'],
        big: ['That there is a proper hand.', 'Did you see that? I do not think you saw that.'],
        quad: ['Four of a kind. I will take a moment to enjoy this.'],
        last2: ['Two cards. And one of them is mean.', 'Two left. The pressure is a great seasoning.'],
        last1: ['One card, partner. Just one.', 'Down to one. Do not look at me like that.'],
        win: ['That is how it is done in Amarillo.', 'Out! Somebody get this man a steak.', 'I would like to thank my mother and my stubbornness.'],
        lose: ['{w}. Alright. Alright. I am not mad. I am stoic.', 'Well, shoot. Good game, {w}.'],
        stuck: ['So many cards. I will be in the car.', 'That hurt more than a Cowboys loss.'],
        beaten: ['Oh, you want to play THAT way.', 'Fine. Take it. It is just a trick.'],
        youBig: ['Dang. That was nice.', 'Now that is a play you do not see every day.'],
        youLast1: ['One card? Well, I did not like this game anyway.', 'You are on one. I am sweating through my hat.'],
        youWin: ['You win. I will be fine. I will be fine in an hour.', 'Respect. Do not let it go to your head.'],
        youStuck: ['Tough luck, friend. It happens to the best of us. Mostly me.', 'Pull up a chair. The cards are not going anywhere.'],
        idle: ['Whenever you are ready. No rush. I rushed once and it was a mistake.']
      } },
    { id: 'ruth', name: 'Grandma Ruth', tag: 'Crossword Predator', from: 'Scranton, PA', skill: 0.95, bold: 0.35, patience: 0.8,
      L: {
        deal: ['Sweetheart, I have been playing this since before your parents were a rumor.', 'Do you want a mint? You will need the sugar for the loss.', 'I will go easy on you. I will not, but I will smile.'],
        lead: ['A little pair, dear. Like a cardigan: harmless.', 'Let us start nice and gentle.', 'Oh, I will lead. Somebody has to.'],
        pass: ['No, thank you, dear.', 'I will pass. I am not in a hurry. I am 78.', 'Pass. I have time. I have so much time.'],
        two: ['And here is the two. Mind your fingers.', 'Surprise! It is a two. I am full of those.', 'A two, dear. For the people at the back.'],
        big: ['Five cards, sweetheart. Do not feel bad. Feel educated.', 'Oh, was that too much? It was exactly enough.'],
        quad: ['Four of a kind, dear. Mind your language.'],
        last2: ['Two cards left. I am as calm as a pot roast.', 'Two. Pass the tea.'],
        last1: ['One card, dear. Nobody tell my daughter I am winning again.', 'Down to one. I could do this in my sleep. And I have.'],
        win: ['That is game, dear. I took the liberty of winning.', 'I was going to let you win. I changed my mind.', 'Bingo. Wrong game. Same energy.'],
        lose: ['{w}, dear, you play very well. I would like your recipe.', 'Well. {w} wins. I will bake about it.'],
        stuck: ['I have more cards left than I have patience.', 'This is what I get for playing with people younger than my casserole dish.'],
        beaten: ['Oh, that is nice, dear. It will not matter.', 'You beat me. I will allow it.'],
        youBig: ['Oh my, somebody has been practising.', 'Mmm. Look at you. I am almost proud.'],
        youLast1: ['One card? I am now eating all the mints myself.', 'You are on one, dear. I would be worried if I were you. Wait, I am you. I am worried.'],
        youWin: ['You won! I am a very gracious loser. Ask anyone. Do not ask my daughter.', 'Congratulations, dear. Enjoy it. It will be brief.'],
        youStuck: ['Oh, honey. That is a big hand to be stuck with.', 'Come here, dear. Have a mint. It does not help.'],
        idle: ['Take your time, dear. I have a crossword.']
      } },
    { id: 'aldric', name: 'Sir Aldric', tag: 'Honour-Bound Aggressor', from: 'Before the Year 1400', skill: 0.35, bold: 0.92, patience: 0.05,
      L: {
        deal: ['Hark! The cards are dealt. Let honour guide thy hand.', 'By my sword, may the best knight win. That is me.', 'I have never lost at this game. I have also never played it.'],
        lead: ['I lead! For glory!', 'Behold, a card! Quake!', 'I charge forth with this modest card!'],
        pass: ['I pass. A knight retreats only to charge again.', 'Pass. Honour demands it. Mostly my knees do.', 'I yield the trick. (I do not yield the war.)'],
        two: ['TWO! Hear the trumpets!', 'Behold the mighty two! Bow, peasants!', 'I smite thee with a two!'],
        big: ['Witness! Five cards! A veritable cavalry!', 'A flourish! A flourish most noble!'],
        quad: ['FOUR OF A KIND! The dragon is slain!'],
        last2: ['Two cards remain! The final charge!', 'Two! The end draws nigh!'],
        last1: ['ONE CARD! Hold thy breath, rogues!', 'One! My destiny sits in my gauntlet!'],
        win: ['VICTORY! Sound the horns! Alert the scribes!', 'I have won! This shall be sung in taverns!', 'Out of cards, and thus, out of foes!'],
        lose: ['{w} hath bested me. I shall not forget this. I shall forget it by supper.', 'A worthy foe, {w}! I demand a rematch at dawn!'],
        stuck: ['So many cards! The Fates are cruel!', 'My hand is a burden, my lord.'],
        beaten: ['Cur! Thou hast countered my strike!', 'A fine parry, knave!'],
        youBig: ['What sorcery is this?!', 'A most devious hand, I swear it!'],
        youLast1: ['One card! The foe is nearly spent! Or, uh, I am.', 'To arms! They are down to one!'],
        youWin: ['Thou hast won! I salute thee, then I weep!', 'Well fought! Though I did not witness how.'],
        youStuck: ['Fear not, friend. Even St. George lost a few hands.', 'Alas, the cards were not with thee.'],
        idle: ['Fie! The delay! Did thy squire eat the clock?']
      } },
    { id: 'gabe', name: 'Gabe', tag: 'Open-Bar Optimist', from: 'Sacramento, CA', skill: 0.15, bold: 0.6, patience: 0.25,
      L: {
        deal: ['Oh we are playing? I thought we were hugging!', 'Heh heh. Cards. I love these. They are rectangles.', 'I am going to win this. I can feel it. That might be the drink. Anyway.'],
        lead: ['I will play… this one? It has a pretty face.', 'Pair of something! Sure!', 'I lead! Do I lead? I lead.'],
        pass: ['I pass. Can you pass the nachos, too?', 'Pass! I am saving it. For later. I will remember.', 'Pass. I think. Is it my turn? It is. Pass.'],
        two: ['Is that the big one? That is the big one! Whoops. Cool.', 'I got a two! Nobody tell the others.', 'Two! That is two more than I deserve!'],
        big: ['Wait, that is a… thing? Did I make a thing?', 'Look at that! Five cards! I do not know why!'],
        quad: ['Four of a kind? I only wanted one of them!'],
        last2: ['Two cards? Already? We just got here!', 'Two left. I would like to thank the open bar.'],
        last1: ['One card!! Wait, am I good at this?!', 'One card! This is the best day of my life!'],
        win: ['I WON?! Did I WIN?! Round of drinks on me! (They are free, though.)', 'Oh wow. Oh no. Oh wow! I did a good!'],
        lose: ['{w} won! Great job, buddy! I love this for you!', 'That is okay. I did not lose. I was just not winning.'],
        stuck: ['I have all the cards. I am rich in cards.', 'Look at all these cards! I should have played some!'],
        beaten: ['Hey! You beat me! That is rude! And also impressive!', 'Oh no. Oh yes. Oh no.'],
        youBig: ['Whoa. Okay. Do that again.', 'I do not understand what happened but I am on your side.'],
        youLast1: ['You are on one card! Go! Go!', 'One card! I am rooting for you, even though that is bad for me!'],
        youWin: ['You won! Group hug! (Not really. Stay back.)', 'You are a champion! I am a… friend of champions!'],
        youStuck: ['Aw buddy. Have a pretzel.', 'That is okay. We have all been there. Often. Daily.'],
        idle: ['Take your time. I am watching a bird.']
      } },
    { id: 'unit7', name: 'Unit 7', tag: 'Rule-Following Robot', from: 'The Toy Aisle', skill: 0.85, bold: 0.3, patience: 0.6,
      L: {
        deal: ['INITIALIZING GAME. FUN LEVEL: ADEQUATE.', 'Cards have been distributed. Please remain calm and competitive.', 'Probability of victory: 25 percent. Probability of gloating: 100.'],
        lead: ['LEADING WITH OPTIMAL CARD. BEEP.', 'Calculating. Calculating. Pair.', 'This card was selected by 14 internal committees.'],
        pass: ['PASS. NO COMMENT. NO EMOTION.', 'Passing. Please do not file a complaint.', 'Beep. Pass. Boop.'],
        two: ['DEPLOYING TWO. IT IS VERY BIG.', 'The two has been released. Please evacuate the trick.', 'Two. As foretold in the manual.'],
        big: ['FIVE CARDS DEPLOYED. EFFICIENCY: 100 PERCENT.', 'Combination detected. Combination executed.'],
        quad: ['FOUR OF A KIND. DOES NOT COMPUTE. EXCEPT IT DOES.'],
        last2: ['TWO CARDS REMAIN. ANXIETY MODULE: NOT INSTALLED.', 'Two cards. Initiating dramatic pause.'],
        last1: ['ONE CARD. ALL SYSTEMS: SWEATING.', 'Single card remaining. Please do not look at the fan.'],
        win: ['GAME OVER. I WIN. THIS IS NOT A DRILL.', 'Victory achieved. Initiating small victory dance. (Rotates 4 degrees.)'],
        lose: ['{w} HAS WON. UPDATING GRUDGE DATABASE.', 'Congratulations {w}. Your prize is my silent resentment.'],
        stuck: ['HAND SIZE: UNACCEPTABLE. REBOOTING DIGNITY.', 'Too many cards. Please insert more turns.'],
        beaten: ['YOUR PLAY HAS BEEN NOTED. AND RESENTED.', 'Error: I was supposed to win that trick.'],
        youBig: ['THAT WAS ADEQUATELY COOL.', 'Analysis: you are slightly good at this.'],
        youLast1: ['USER IS ON ONE CARD. THREAT LEVEL: ORANGE.', 'Alert. Alert. The human has one card.'],
        youWin: ['USER WINS. INITIATING GRACIOUS LOSER PROTOCOL. ...Done.', 'Congratulations. I will remember this forever. It is stored on a disk.'],
        youStuck: ['USER HAS MANY CARDS. EMPATHY: LOADING… LOADING…', 'Condolences. Here is a complimentary tissue (not included).'],
        idle: ['WAITING FOR HUMAN. WAITING. WAITING. STILL WAITING.']
      } },
    { id: 'pidge', name: 'Pidge', tag: 'Opportunistic Scavenger', from: 'The Fountain Outside', skill: 0.3, bold: 0.6, patience: 0.4,
      L: {
        deal: ['*coo*', '*head tilt*', '*coo coo* (Translation: I have eight cards that are worth snacks.)'],
        lead: ['*taps card with beak*', '*pecks a card out*', '*coo* (Translation: Pair.)'],
        pass: ['*looks away, pretends not to care*', '*flaps once, passes*', '*coo* (Translation: Not today.)'],
        two: ['*COO!* (Translation: BIG BIRD.)', '*flaps wings at the two*', '*coo coo* (Translation: Behold.)'],
        big: ['*fluffs up all feathers*', '*coo coo coo* (Translation: This is called a run, and I am running.)'],
        quad: ['*COOOO* (Translation: The whole flock is here.)'],
        last2: ['*nervous pecking*', '*coo* (Translation: Two. Two cards. Do not look.)'],
        last1: ['*stands very still*', '*coo* (Translation: One. I could drop it any time. I will drop it.)'],
        win: ['*victory strut, one lap around the table*', '*COO COO COO* (Translation: I am the pigeon king.)'],
        lose: ['*stares at {w} with one eye*', '*coo* (Translation: {w} is on my list.)'],
        stuck: ['*sits on the cards*', '*coo* (Translation: Cards are not food. Why do I have so many?)'],
        beaten: ['*glares with one orange eye*', '*pecks the table twice, aggressively*'],
        youBig: ['*stares in awe*', '*coo* (Translation: That one was shiny.)'],
        youLast1: ['*bobs head anxiously*', '*coo* (Translation: You are almost out. I will steal your snack.)'],
        youWin: ['*offers a feather as a tribute*', '*coo* (Translation: Bread? Please?)'],
        youStuck: ['*pats your hand with a wing*', '*coo* (Translation: It is just cards. It is just bread.)'],
        idle: ['*taps the table. Taps again.*']
      } },
    { id: 'wisp', name: 'Wisp', tag: 'Patient Haunter', from: 'The Hotel Basement', skill: 0.75, bold: 0.3, patience: 0.85,
      L: {
        deal: ['Oooooh. A fresh deck. It smells of 1923.', 'The cards are cold. Like me. It is a metaphor.', 'I have played this game for 187 years. I am still not good.'],
        lead: ['Ooooh, here is a card.', 'I lead… from beyond.', 'A pair, whispered from the walls.'],
        pass: ['Wooooo-no thanks.', 'I pass. Through the trick. Like a ghost.', 'Pass. I will haunt the next one.'],
        two: ['BOO. It is a two.', 'The two rises from the grave.', 'Wooooo. That is a very big two.'],
        big: ['I once did this to a bishop, in 1888.', 'Spooky and efficient.'],
        quad: ['Four of a kind. The spirits are pleased.'],
        last2: ['Two cards… I can hear them breathing.', 'Two left. The lights are flickering. That may be me.'],
        last1: ['One card… and a long, long sigh.', 'One. I am practically a spectre.'],
        win: ['I have won. It is lonely at the top. And at the bottom. And everywhere.', 'Out! I am so alive right now. Figuratively.'],
        lose: ['{w} wins. I am not bitter. I am translucent.', 'Congratulations, {w}. May you be haunted by victory.'],
        stuck: ['So many cards. I am literally haunted by them.', 'I am going to go sit in a wall for a while.'],
        beaten: ['Well. That was solid for a living person.', 'You beat me. I will remember it. For centuries.'],
        youBig: ['Eeeek. Nice.', 'I felt a chill. That was your hand.'],
        youLast1: ['One card… I will whisper something to the dealer.', 'You are on one. The temperature just dropped.'],
        youWin: ['You win. I shall haunt your next hand a little.', 'Well played, mortal. Take your victory and be mortal.'],
        youStuck: ['A heavy hand. I know the feeling. I have chains.', 'I am so sorry. Please accept this cold shoulder.'],
        idle: ['Take your time. I have eternity. It is slightly boring.']
      } },
    { id: 'pat', name: 'Nurse Pat', tag: 'Exhausted Realist', from: 'Tucson, AZ', skill: 0.65, bold: 0.4, patience: 0.6,
      L: {
        deal: ['I just came off a twelve. Be gentle. Or be brutal. I will not notice.', 'Let me guess: it is my deal. It is always my deal.', 'Deal them. I will be here, drinking cold coffee.'],
        lead: ['I will lead. I am used to being in charge of everything.', 'Pair. Quick. Clean. No complications.', 'Leading with something I do not need.'],
        pass: ['Pass. My feet hurt.', 'No. I am going to sit this one out.', 'Pass. Nothing is wrong. Nothing is ever wrong. Pass.'],
        two: ['I am playing a two. I am playing it with great fatigue.', 'Two. Stat.', 'Here is a two. Please do not make me explain it.'],
        big: ['That is a combination. That is a lot of cards. I did that.', 'Five cards. Do I get a break now?'],
        quad: ['Four of a kind. This is the best thing that has happened to me this week.'],
        last2: ['Two cards. I will let it be dramatic.', 'Two left. I have survived worse.'],
        last1: ['One card. It is not as scary as the ER.', 'One. I will give you three seconds of suspense.'],
        win: ['Out of cards! Can I go home now?', 'I won! Put it in my chart.', 'I won something! Quick, write it down before I wake up.'],
        lose: ['{w} wins. Good for you. I need a nap.', 'Congrats, {w}. I will just go lie down for a bit.'],
        stuck: ['That is a lot of cards. That is an overnight shift.', 'Wonderful. I am as stuck as the pharmacy line.'],
        beaten: ['Okay. Fair. That was a good one.', 'You are lucky I am tired.'],
        youBig: ['Whoa. That is what we call a “hot streak.”', 'Okay, hotshot.'],
        youLast1: ['You are on one card. My heart rate is now elevated.', 'One card, huh. Do you want my blood pressure too?'],
        youWin: ['Good game. I am too tired to be bitter.', 'You won. Take a victory lap. I will take a nap.'],
        youStuck: ['Oof. Deep breaths. Hydrate. Pass me that deck.', 'You will live. Probably.'],
        idle: ['Take your time. I will just close my eyes. For a second.']
      } },
    { id: 'brock', name: 'Brock', tag: 'Leveraged Optimist', from: 'Newport Beach, CA', skill: 0.4, bold: 0.95, patience: 0.1,
      L: {
        deal: ['Bro. Bro. Bro. We are about to crush this.', 'I read a thread about Big Two. I am basically a pro.', 'All in on the cards. I mean the whole hand. Not literally.'],
        lead: ['I am leading. Because alpha.', 'Pair, bro. Pair of momentum.', 'This is a high-growth lead.'],
        pass: ['Pass. Strategic. It is a long game.', 'I am passing to build leverage.', 'Pass. I will be buying the dip later.'],
        two: ['TWO. TO THE MOON.', 'Bro. It is a two. That is a power move.', 'Sending the two. It is unrealistic not to.'],
        big: ['Look at that! Five cards, bro. Five.', 'Diversified portfolio. Nice.'],
        quad: ['FOUR OF A KIND. I AM SO RICH.'],
        last2: ['Two cards, bro. I can smell the victory.', 'Two. I am basically a billionaire.'],
        last1: ['ONE CARD BRO. ONE.', 'One. I am telling my group chat.'],
        win: ['LET’S GOOOO! I just took the whole pot!', 'Bro I WON! Put me in the hall of fame!', 'Winner winner! Can somebody film me?'],
        lose: ['{w} won? This market is rigged.', 'Congrats {w}. Respect. Not a lot, but some.'],
        stuck: ['This is a temporary correction.', 'I am down bad. I am so down bad.'],
        beaten: ['What?! Bro, you beat me. That is a red candle.', 'Okay, that was clean. I am not mad. I am a little mad.'],
        youBig: ['Dang, bro. That is a very big play.', 'Nice! I am buying whatever you are on.'],
        youLast1: ['Bro you are on ONE. That is insane.', 'You are about to win. I am taking notes.'],
        youWin: ['Okay, you win. I am hosting the rematch. I have a spreadsheet.', 'Bro, that was a masterclass. I am subscribing.'],
        youStuck: ['Brutal. Hold the line, bro.', 'Down bad, huh. Join the club.'],
        idle: ['Bro. The time is ticking. The market is moving.']
      } },
    { id: 'vinny', name: 'Vinny', tag: 'Brooklyn Maniac', from: 'Brooklyn, NY', skill: 0.3, bold: 0.85, patience: 0.05,
      L: {
        deal: ['Alright alright alright, who is ready to get robbed?', 'I got a feeling. That is the pizza. But also the cards.', 'Deal! Let’s go! I got somewhere to be! I do not!'],
        lead: ['Lead! Look at that! Nobody can touch it!', 'Pair! Pair! Pair! You gonna deal with it?', 'Here we go! Here we go!'],
        pass: ['Pass? PASS? I do not pass! …Okay I pass.', 'Fine! Pass! I will get you next time!', 'Pass. But I want it noted that I wanted to.'],
        two: ['TWO! HA! You see that? You SEE that?!', 'That is a TWO, my friend! A TWO!', 'Bang! Two! You are welcome!'],
        big: ['That is how you do it in Brooklyn!', 'A run? You bet your sweet life a run!'],
        quad: ['FOUR OF A KIND! HA HA! I AM GONNA BE SICK!'],
        last2: ['Two cards! I am a freight train!', 'Two cards. And a prayer. And a cannoli.'],
        last1: ['ONE CARD! YOU HEAR ME?! ONE!', 'One card! I got a cousin in the cards business!'],
        win: ['I WIN! Tell your friends! Tell your enemies!', 'Out! Out out out! That is how it is done!', 'Who is the man?! I am the man!'],
        lose: ['{w}?! Unbelievable! Cheater! (Kidding. Mostly.)', 'Congrats, {w}. I hate you with love.'],
        stuck: ['Look at all these cards! It is a mugging!', 'I am a victim of the shuffle!'],
        beaten: ['You gotta be kidding me! Who raised you?!', 'Ay! Watch it with the beating me!'],
        youBig: ['OH! Did you SEE that?! I saw that!', 'Okay okay okay. That was nice.'],
        youLast1: ['You are on ONE?! I want a recount!', 'One card! Somebody distract the dealer!'],
        youWin: ['You win. I am not crying. It is the onions. I had onions.', 'Nice game. Rematch? Double or nothing? Triple?'],
        youStuck: ['Aw. Come here. Come here. Have a slice.', 'That is rough. I am so sorry. (I am so happy.)'],
        idle: ['I got an appointment in 2030! Hurry up!']
      } },
    { id: 'zora', name: 'Madame Zora', tag: 'Psychic Calling Station', from: 'New Orleans, LA', skill: 0.45, bold: 0.5, patience: 0.5,
      L: {
        deal: ['The cards whisper to me. Mostly “please stop touching us.”', 'I see… thirteen cards in your future.', 'The spirits say: someone at this table will lose. The spirits are very specific.'],
        lead: ['The stars align for a pair.', 'I lead, as foretold.', 'The tea leaves said a pair. And a nap.'],
        pass: ['The spirits tell me to pass.', 'I see… nothing. I pass.', 'The cards are cloudy. Pass.'],
        two: ['The two! It was in the tea leaves!', 'Behold! The two! The spirits are LOUD.', 'A two! The crystal ball approves.'],
        big: ['The cosmos arranged these five. I merely played them.', 'A run! The universe aligns!'],
        quad: ['FOUR OF A KIND! The cosmos is showing off.'],
        last2: ['Two cards. The veil grows thin.', 'I see two cards in my near future.'],
        last1: ['One card… I see a victory! Or a nap!', 'One card, and the spirits are cheering.'],
        win: ['I win! As foretold! (I foretold nothing, but I win!)', 'I have won! The cards never lie! Except to others!'],
        lose: ['{w} wins. I saw that. I just did not say it.', 'The spirits predicted {w} would win. They hid it from me.'],
        stuck: ['My crystal ball is crying.', 'Many cards. A great burden. A great, great burden.'],
        beaten: ['You beat me! The spirits are shocked!', 'Hmm. The tea leaves failed me.'],
        youBig: ['I did not see that coming. Which is awkward.', 'The spirits gasp. I gasp. We all gasp.'],
        youLast1: ['I see one card in your hand… and a lot of chaos.', 'The spirits say: you are about to win. They are rude.'],
        youWin: ['You win. I knew it. Pay me for the reading.', 'Congratulations! The spirits sent you a gift. It is “nothing.”'],
        youStuck: ['I see… many cards… and many tears.', 'The tea leaves say: “Next time.”'],
        idle: ['The spirits are impatient. And so am I.']
      } },
    { id: 'tony', name: 'Big Tony', tag: 'Self-Proclaimed People Reader', from: 'Las Vegas, NV', skill: 0.55, bold: 0.6, patience: 0.4,
      L: {
        deal: ['I can read every one of you. Especially you. Nothing there. Impressive.', 'I read people for a living. I read all of you like a menu.', 'Relax, friends. Tony is here. Tony knows.'],
        lead: ['Lead. You can tell I am confident. It is my posture.', 'A pair. Look at my eyes. Tell me what I have.', 'I lead because I want to see who blinks.'],
        pass: ['Pass. And no, that is not a tell.', 'I pass. You will wonder why. Good.', 'Pass. I am being unpredictable.'],
        two: ['The two. I knew you were weak.', 'A two. I saw it in your eyebrow.', 'Two! Tony loves a good two!'],
        big: ['See that? I read you five cards ago.', 'That is called a combo, folks. Tony invented it.'],
        quad: ['Four of a kind! I told you I could read people!'],
        last2: ['Two cards. You are sweating. Why are YOU sweating?', 'Two left. I am calm. Look at my hands. Do not look at my hands.'],
        last1: ['One card. I have never been more relaxed.', 'One! Do not look at me. Do look at me. Do not.'],
        win: ['Out! Tony reads again! Never doubt Tony!', 'That is what we call a performance!', 'I knew it. I knew it the whole time.'],
        lose: ['{w} won? I let them. It was part of the read.', 'I had {w} figured out the whole time. I just did not use it.'],
        stuck: ['I was baiting you. That is a lot of cards. I baited you.', 'The thing about being stuck is… I did it on purpose.'],
        beaten: ['Hm. That… was in my read. Slightly different.', 'I did not see that coming. I saw it, but I did not see it.'],
        youBig: ['Okay, Tony did not read that. Tony is rattled.', 'That was… good. I am a little sick.'],
        youLast1: ['You are on one. I knew it. I told everyone. I did not tell anyone.', 'One card, and I sense fear. It is mine.'],
        youWin: ['I let you win. It builds character. Mine.', 'Good game. I am proud. I am furious.'],
        youStuck: ['I knew you would be stuck. I read it in your hat.', 'I feel for you. Tony feels. Tony feels a lot.'],
        idle: ['I can see you thinking from here. Tony sees all.']
      } },
    { id: 'gloria', name: 'Gloria', tag: 'Retired Showgirl', from: 'Henderson, NV', skill: 0.85, bold: 0.55, patience: 0.5,
      L: {
        deal: ['Darlings, I have played for bigger stakes in smaller outfits.', 'I do love an audience. Do deal.', 'Let us make this fabulous. Or at least loud.'],
        lead: ['I shall open. It would be rude not to.', 'A pair, darling. With a flourish.', 'I will take the stage, thank you.'],
        pass: ['Pass, darling. I never beg for the spotlight.', 'I pass. For dramatic effect.', 'Not this one, sweetie. I am pacing myself.'],
        two: ['Ta-da! The two!', 'A two, darling. Applause, please.', 'I saved this for the finale.'],
        big: ['And for my next number: five cards!', 'That, darling, is called choreography.'],
        quad: ['Four of a kind! The finale!'],
        last2: ['Two cards left, darling. The curtain is falling.', 'Two. I can hear the orchestra tuning.'],
        last1: ['One card! Dim the lights!', 'One card, darling. Cue the drumroll.'],
        win: ['Thank you, thank you! You are too kind!', 'That is a curtain call, darlings.', 'I won! Do not clap. Well. Clap a little.'],
        lose: ['{w}, darling, you stole my scene.', 'Well played, {w}. I will take the bow after this.'],
        stuck: ['What a cast of characters I have been dealt!', 'This is a flop, darling. A fabulous flop.'],
        beaten: ['Oooh. You have stage presence.', 'You stole my moment! I adore it!'],
        youBig: ['Brava, darling! Brava!', 'Now that, darling, is show business.'],
        youLast1: ['You are on one? The tension! Chef’s kiss.', 'One card. The audience is on the edge of its seat.'],
        youWin: ['You win! Take a bow, darling.', 'Bravo! Flowers are on me. Figurative flowers.'],
        youStuck: ['Darling, every great performer has a bad night.', 'Chin up. It is only a catastrophe.'],
        idle: ['Darling, the audience is waiting. So am I.']
      } },
    { id: 'xander', name: 'Xander', tag: 'Middle Manager, Q4 Review', from: 'Columbus, OH', skill: 0.35, bold: 0.9, patience: 0.15,
      L: {
        deal: ['Let us circle back on these cards after the deal. Actually, let us not.', 'I have blocked out thirty minutes for this hand. I will need forty.', 'Per my last shuffle, this should be a straightforward win.'],
        lead: ['Leading, in the spirit of ownership.', 'I will take this lead offline. Not literally. Here it is.', 'Starting with a pair. Let us align on that.'],
        pass: ['I will table this. Pass.', 'Passing. Please note that for the minutes.', 'Pass. I will loop back.'],
        two: ['Two. That is what I call a deliverable.', 'A two! We are moving the needle.', 'Two. Synergy.'],
        big: ['Five cards in one turn. That is operational efficiency.', 'A full combination. I would like that in the quarterly report.'],
        quad: ['FOUR OF A KIND. SOMEONE GET HR. THIS IS TOO GOOD.'],
        last2: ['Two cards remaining. Wrapping up.', 'Two left. I can see the finish line from my cubicle.'],
        last1: ['ONE CARD. I WILL BE EXPENSING THIS WIN.', 'One card. Please hold your questions until the end.'],
        win: ['I win. I will be sending a follow-up email.', 'Out! Let me know if you need me to repeat that.', 'Winner. I will be taking the rest of the day off. (I will not.)'],
        lose: ['{w} won? Let us schedule a post-mortem.', 'Congrats, {w}. I will cc my manager.'],
        stuck: ['This is a learning opportunity. A very large one.', 'I have thirteen action items and zero cards played.'],
        beaten: ['I see. I will take that as feedback.', 'Noted. That is a blocker.'],
        youBig: ['That was a strong play. I will say so on your review.', 'Impressive. Can you document your process?'],
        youLast1: ['One card? Please send me the slide deck.', 'You are on one. Let us pretend this is not a performance review.'],
        youWin: ['You won. I am rolling this loss into next quarter.', 'Good game. I will send the invite for the rematch.'],
        youStuck: ['That hand is unrecoverable. I will not put it in writing.', 'Let us take that offline. For your dignity.'],
        idle: ['I have another meeting at the top of the hour.']
      } }
  ];

  /* ---------- lines used by anybody who has no line of their own ---------- */
  const SHARED = {
    deal: ['New hand. Fresh start. Same four people.', 'Cards are out. Somebody is going to be very sad.'],
    lead: ['Leading off.', 'Here we go.', 'Starting with this.'],
    pass: ['Pass.', 'Not this time.', 'I will sit this one out.'],
    two: ['Big two.', 'There is the two.', 'Two, thank you very much.'],
    big: ['Combination!', 'Five cards, one turn.', 'That is a lot of cards.'],
    quad: ['Four of a kind!', 'Are you kidding me?', 'That is a bomb of a play.'],
    sflush: ['Straight flush! In THIS economy?', 'A straight flush. Somebody check the deck.', 'Five in a row, all one suit. That is just showing off.'],
    last2: ['Two cards left.', 'Almost there.'],
    last1: ['One card!', 'Down to one.'],
    win: ['Out!', 'That is the game.', 'Done and done.'],
    lose: ['{w} takes it. Nicely played.', 'Good game, {w}.'],
    stuck: ['That is a lot of cards.', 'Ouch.'],
    beaten: ['Nicely played.', 'Fine, take it.'],
    youBig: ['Nice one.', 'Whoa.'],
    youLast1: ['You are on one card!', 'One card from the human!'],
    youWin: ['You win. Nicely done.', 'Good game.'],
    youStuck: ['Rough one.', 'Ouch. Next hand.'],
    idle: ['Whenever you are ready.', 'Take your time.']
  };

  /* ---------- the announcer: three voices, picked in the settings ---------- */
  const ANN = {
    bubbles: { name: 'Bubbles', tag: 'Relentlessly cheerful', img: 'assets/avatars/bubbles.jpg', talk: 'assets/avatars/bubbles_talk.jpg', blink: 'assets/avatars/bubbles_blink.jpg',
      L: {
        deal: ['Cards are DEALT! Isn’t this the BEST?!', 'New hand! Everybody smile! You at the back, smile!', 'We are LIVE! Thirteen cards each! Wow!'],
        play: ['A play! A real, actual play!', 'Cards on the table! What a time to be alive!', 'And down they go!'],
        pass: ['Passes! Which is also a valid life choice!', 'A pass! Restraint is so underrated!'],
        two: ['A TWO! The biggest card in the deck! Wowee!', 'That is a TWO, folks! Somebody call somebody!'],
        run: ['A RUN! Look at those cards go!', 'Five in a row! That is basically a parade!'],
        flush: ['A FLUSH! Same suit! They are best friends!', 'All one colour! So pretty!'],
        full: ['A FULL HOUSE! Come on in, everybody!', 'Three and two! A little family!'],
        quad: ['FOUR OF A KIND! My heart! My heart!', 'Quads! I may need to sit down! I am already sitting!'],
        sflush: ['A STRAIGHT FLUSH! I AM SOBBING! WITH JOY!', 'The rarest thing at the table! Treasure it!'],
        last1: ['One card left! The tension! I am eating my own sleeve!', 'ONE CARD! Hold on to your hats! And your cards!'],
        last2: ['Two cards left! Wow, wow, wow!', 'Down to two! Everybody’s favourite number after one!'],
        win: ['And we have a WINNER! Everybody’s a winner! (Not really.)', 'Out of cards! Time for confetti! (There is no confetti. There is.)'],
        youWin: ['YOU WON! I AM SO PROUD OF YOU! I knew it from the start!', 'You did it! The champion of the table!'],
        youStuck: ['Aw. That is a lot of cards. But look, the sun is shining!', 'You are stuck with some cards, but also with ME!'],
        streak: ['A STREAK! You are on FIRE! Not literally. Please no.', 'Another win! The table loves you! Mostly!']
      } },
    sal: { name: 'Sal', tag: 'Chain-smoking veteran', img: 'assets/avatars/sal.jpg', talk: 'assets/avatars/sal_talk.jpg', blink: 'assets/avatars/sal_blink.jpg',
      L: {
        deal: ['Cards. Thirteen each. Do not ask me how long I have been doing this.', 'Deal’s done. Try not to embarrass yourselves.', 'Another hand. Another decade.'],
        play: ['Cards on the table. That is the job.', 'Play. Pass. Repeat. That is life.', 'Mm.'],
        pass: ['Pass. Wise.', 'A pass. Smart, in the way a nap is smart.'],
        two: ['The deuce. High card, low drama.', 'A two. Respect the two.'],
        run: ['Straight. Five cards in a row. Do not get used to it.', 'A run. I saw one in ’87.'],
        flush: ['Flush. Same suit. Colour-coordinated.', 'A flush. Easy on the eyes.'],
        full: ['Full house. Three and a pair. Neighbours.', 'That is a boat. As we say in the trade.'],
        quad: ['Quads. Thirty years, I have seen it eleven times.', 'Four of a kind. Take a picture.'],
        sflush: ['Straight flush. I will need a minute.', 'Straight flush. I need a drink. And a cigarette.'],
        last1: ['One card. I have seen men weep over less.', 'One card left. Somebody is going to be unhappy.'],
        last2: ['Two. This is where it gets interesting.', 'Two cards. Time to pay attention.'],
        win: ['That is the hand. Pay up.', 'Out. As it was written.'],
        youWin: ['You won. Do not let it go to your head. It is a short trip.', 'Nice one, kid. Do not make me say it twice.'],
        youStuck: ['Rough. I have seen worse. I have dealt worse.', 'That is a lot of cards, kid. That is a long night.'],
        streak: ['Winning again. I am watching you.', 'Streak. The house is… concerned.']
      } },
    vex: { name: 'Countess Vex', tag: 'Dramatic lounge dealer', img: 'assets/avatars/vex.jpg', talk: 'assets/avatars/vex_talk.jpg', blink: 'assets/avatars/vex_blink.jpg',
      L: {
        deal: ['Fate has been shuffled. Do try to look surprised.', 'The cards have chosen. They always do.', 'A new hand, darlings. Let the tragedy begin.'],
        play: ['And so it begins… with a card.', 'Another card falls. A tiny death.', 'The plot thickens.'],
        pass: ['A pass. A coward’s grace.', 'One yields. Sometimes silence is the loudest card.'],
        two: ['The two! The queen of cards! The thorn in everyone’s side!', 'Behold the deuce. All bow.'],
        run: ['A run! Ascending, as in a Greek tragedy!', 'Five cards in sequence. Poetry.'],
        flush: ['A flush! The suit is united! Fatally so!', 'A single suit. How very dramatic.'],
        full: ['A full house! Three and two! A family drama!', 'The three and the two. A love triangle, practically.'],
        quad: ['Four of a kind! The universe bends!', 'Quads! I faint. (I do not faint. I am being theatrical.)'],
        sflush: ['A straight flush! The gods themselves applaud!', 'Mortals, you have witnessed greatness.'],
        last1: ['One card remains! Death approaches, in a very small hat!', 'A single card. The last breath of the hand.'],
        last2: ['Two cards left! The final act!', 'Two. The curtain trembles.'],
        win: ['The hand is over. Victory is a lonely throne.', 'And so ends the tragedy. With a winner.'],
        youWin: ['You have won! I had foreseen it. I had also foreseen the wine.', 'A triumph, darling! Take your bow!'],
        youStuck: ['A tragedy in thirteen acts. Poor darling.', 'Many cards remain. Many sorrows with them.'],
        streak: ['Again?! Is this destiny or insolence?', 'A streak! The stars are enchanted!']
      } }
  };

  /* ---------- end-of-hand roasts and toasts for the summary sheet ---------- */
  const SUMMARY = {
    youWin: ['You went out first. The other three are pretending it was a close one.', 'Victory! The cards in the other hands are crying.', 'Clean win. Somebody get you a trophy. Preferably a small one.', 'You won! The table is furious in a very civil way.', 'Out first. Elegance. Menace. A little luck.'],
    youLoseSmall: ['You were close. In the way that the Titanic was close to a port.', 'So close. And yet the opposite of winning.', 'A near miss. The kind they put on a plaque and then hide.', 'You lost, but with style. Mostly with a few cards.'],
    youLoseBig: ['You are holding a LOT of cards. Consider it a collection.', 'That is the kind of loss you tell people about at parties. Briefly.', 'You have been served. In bulk.'],
    broke: ['The pit boss has seen your face and quietly slid you a fresh stack. Do not ask questions.', 'You are out of chips. A kind stranger has handed you more. This is not a metaphor.'],
    streak: ['{n} in a row. The other players have started whispering.', '{n} straight. Please stop. Please keep going.'],
    bigWin: ['Three people owe you money. All three would like to leave.', 'The pot is heavy. So is the silence at the table.']
  };

  const TIPS = [
    'The 2 is the highest card. Yes, the lowest number is the highest card. This is Big Two, not Little Two.',
    'The lowest card (the 3 of diamonds in most rule sets) opens the first hand. It is the hardest card to get rid of and the easiest to be embarrassed by.',
    'Pairs and triples are the quickest way to get rid of cards. Singles are slow. Slow is how you lose.',
    'Passing is not weakness. Passing is saving your 2 for a trick that deserves it.',
    'When someone is down to one card, think twice before leading a single. The rules might force your highest card out.',
    'A straight beats a pair of whatever you are afraid of. Wait, no. Different types never compete. That is the rule.',
    'The suit order mostly matters on ties (and for flushes in some rule sets). In the usual order, spades is the king of ties.',
    'Spades beat hearts beat clubs beat diamonds. If you ever forget, remember: the order is alphabetical in a language nobody speaks.',
    'If you hold the lowest card, you start the first hand. You also have no choice. That is called “destiny.”',
    'Save the two. The two is not a card. The two is a promise.',
    'Five-card hands rank: straight, flush, full house, four of a kind, straight flush. Memorise it. Or do not. I am not your boss.',
    'A flush beats a straight. A full house beats a flush. A bad mood beats everything.',
    'In the last-card moment, the opponent can only win with a single. Make them regret asking.',
    'Big hands are for emptying your hand. Small hands are for keeping control. Neither is for bragging. Brag anyway.',
    'You can pass when you cannot beat the table. You can also pass when you CAN. That is called “playing smart,” or “being scared.”',
    'The coach panel can show you the cheapest winning play. It does not judge. The bots do.'
  ];
  const NAMES_TIPS = 'Tips come up between hands.';

  /* ---------- picking lines ---------- */
  const lastPick = {}, bag = {};
  /* a shuffle bag: every line in a pool is used once before any repeats, and the same line never comes up twice in a row */
  const pick = (arr, tag) => {
    if (!arr || !arr.length) return '';
    let b = bag[tag]; if (!b || !b.length || b.some(i => i >= arr.length)) { b = bag[tag] = arr.map((_, i) => i); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; } if (arr.length > 1 && arr[b[b.length - 1]] === lastPick[tag]) { const t = b[0]; b[0] = b[b.length - 1]; b[b.length - 1] = t; } }
    return (lastPick[tag] = arr[b.pop()]);
  };
  const fill = (s, ctx) => s.replace(/\{(\w+)\}/g, (m, k) => ctx && ctx[k] !== undefined ? ctx[k] : m);
  const byId = {}; CAST.forEach(p => { byId[p.id] = p; });
  /** what an opponent says for an event ('' when there is nothing to say) */
  function say(id, ev, ctx) { const p = byId[id], pool = (p && p.L[ev] && p.L[ev].length ? p.L[ev] : SHARED[ev]); const s = pick(pool, id + ':' + ev); return s ? fill(s, ctx) : ''; }
  /** what the announcer says */
  function announce(id, ev, ctx) { const a = ANN[id] || ANN.bubbles, pool = a.L[ev] || (ANN.bubbles.L[ev]); const s = pick(pool, 'ann:' + id + ':' + ev); return s ? fill(s, ctx) : ''; }
  const summary = (k, ctx) => fill(pick(SUMMARY[k], 'sum:' + k) || '', ctx);
  const tip = () => pick(TIPS, 'tip');
  const count = () => { let n = 0; CAST.forEach(p => { for (const k in p.L) n += p.L[k].length; }); for (const k in SHARED) n += SHARED[k].length; for (const a in ANN) for (const k in ANN[a].L) n += ANN[a].L[k].length; for (const k in SUMMARY) n += SUMMARY[k].length; return n + TIPS.length; };

  BT.cast = { CAST, byId, SHARED, ANN, SUMMARY, TIPS, say, announce, summary, tip, count };
  if (typeof module !== 'undefined' && module.exports) module.exports = BT;
})(typeof window !== 'undefined' ? window : globalThis);
