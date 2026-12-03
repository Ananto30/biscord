// Funny display names for other players, derived from their socket id so the
// same player gets the same name in the roster and in chat.

const ADJECTIVES = [
    'Crazy', 'Tall', 'Sleepy', 'Grumpy', 'Sneaky', 'Dizzy', 'Fluffy', 'Wobbly', 'Giggly', 'Bouncy',
    'Cosmic', 'Sneezy', 'Jolly', 'Lazy', 'Mighty', 'Noisy', 'Silly', 'Snazzy', 'Sparkly', 'Tiny',
    'Wacky', 'Zany', 'Chunky', 'Dapper', 'Goofy', 'Hungry', 'Jazzy', 'Moody', 'Nutty', 'Peppy',
    'Quirky', 'Rowdy', 'Soggy', 'Thrifty', 'Turbo', 'Wiggly', 'Yodeling'
];

const ANIMALS = [
    'Rabbit', 'Elephant', 'Penguin', 'Walrus', 'Otter', 'Hamster', 'Llama', 'Narwhal', 'Platypus', 'Badger',
    'Possum', 'Moose', 'Goose', 'Yak', 'Koala', 'Sloth', 'Raccoon', 'Hedgehog', 'Flamingo', 'Beaver',
    'Capybara', 'Ferret', 'Tapir', 'Armadillo', 'Wombat', 'Gerbil', 'Panda', 'Mongoose', 'Axolotl', 'Pelican',
    'Chinchilla', 'Bison', 'Meerkat', 'Lobster'
];

export function hashId(id) {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return hash;
}

export function playerName(id) {
    const hash = hashId(id);
    const adjective = ADJECTIVES[hash % ADJECTIVES.length];
    const animal = ANIMALS[Math.floor(hash / ADJECTIVES.length) % ANIMALS.length];
    return `${adjective} ${animal}`;
}
