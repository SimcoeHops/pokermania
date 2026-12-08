/* Dealer personalities: portrait, voice settings for speech synthesis, and table banter. */
(function (root) {
  'use strict';
  const PM = root.PM, pick = a => a[PM.rng.randInt(a.length)];
  const DEALERS = [
    { id: 'sal', name: 'Sal', tag: 'Chain-smoking veteran', pitch: 0.55, rate: 0.9, quips: ['Thirty years. Seen it all.', 'Cards speak.', 'Make your play, pal.', 'Don\'t look at me, look at your hand.'] },
    { id: 'bubbles', name: 'Bubbles', tag: 'Relentlessly cheerful', pitch: 1.5, rate: 1.15, quips: ['Woo! New hand!', 'Woo! New hand! Somebody\'s about to have a learning experience!', 'Ooh, spicy board!', 'Ante up, my friends!'] },
    { id: 'chief', name: 'Chief', tag: 'Ex-wrestler, gentle giant', pitch: 0.35, rate: 0.85, quips: ['Easy now. Nobody hurry.', 'Chips stay in front of you, champ.', 'Breathe, champ. The chips will still be here. Some of them.', 'Nobody hurry. The cards aren\'t going anywhere and neither am I.'] },
    { id: 'vex', name: 'Countess Vex', tag: 'Dramatic lounge dealer', pitch: 0.8, rate: 0.8, quips: ['Your fate is sealed… by the river.', 'Another soul, another pot.', 'The cards hunger.', 'Do try to bet, darling.'] },
    { id: 'dale', name: 'Dale 3000', tag: 'Uncannily perfect', pitch: 1.0, rate: 1.0, quips: ['Dealing sequence initiated.', 'Probability is indifferent to your feelings.', 'Please place your wager.', 'Enjoy your complimentary variance.'] },
    { id: 'pearl', name: 'Nana Pearl', tag: 'Sweet, razor-sharp', pitch: 1.25, rate: 0.9, quips: ['Bet, sweetie, I haven\'t got all night.', 'I\'ve seen better bluffs at bingo.', 'Eyes on the cards, dear.', 'Lovely hand. Shame about the rest.'] },
  ];
  DEALERS.forEach(d => d.img = 'assets/avatars/' + d.id + '.jpg');
  const byId = Object.fromEntries(DEALERS.map(d => [d.id, d]));
  PM.dealers = { DEALERS, byId, random: () => pick(DEALERS), quip: d => (d && PM.rng.rand() < 0.3) ? pick(d.quips) : null };
})(typeof window !== 'undefined' ? window : globalThis);
