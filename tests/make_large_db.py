"""Build a large, made-up Messages database to test importing a big file.

Usage: python3 tests/make_large_db.py <output file> [megabytes]

Defaults to about 600 MB: roughly 300,000 messages across 3,000 conversations, the size of the Messages
database on a Mac or iPhone that has been in use for years. Every name, number and message is invented.
Rows carry a filler column so the file reaches the size of a real database, where most of the bulk
is data ThreadKeeper does not read.
"""
import os, random, sqlite3, struct, sys

out = sys.argv[1]
target_mb = int(sys.argv[2]) if len(sys.argv) > 2 else 600
n_msgs = target_mb * 512  # rows are sized so that two fit on each 4 KB page
n_people = 3000
random.seed(7)
EPOCH = 978307200


def ns(unix):
    return int((unix - EPOCH) * 1e9)


def attributed(text):
    b = text.encode()
    ln = bytes([len(b)]) if len(b) < 0x80 else b'\x81' + struct.pack('<H', len(b))
    return (b'\x04\x0bstreamtyped\x81\xe8\x03\x84\x01@\x84\x84\x84\x12NSAttributedString\x00\x84\x84\x08NSObject\x00\x85\x92'
            b'\x84\x84\x84\x08NSString\x01\x94\x84\x01+' + ln + b + b'\x86\x84\x02iI\x01\x05\x92' + b'\x00' * 300)


WORDS = ('ok thanks see you soon dinner is ready can you grab milk on the way home running late be there in ten '
         'the kids are asleep what time is pickup did you pay the power bill love you call me when you can '
         'where are you meeting moved to three happy birthday the car is at the mechanic').split()


def sentence():
    return ' '.join(random.choice(WORDS) for _ in range(random.randint(2, 14)))


if os.path.exists(out):
    os.remove(out)
c = sqlite3.connect(out)
c.executescript('''
PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
CREATE TABLE handle(ROWID INTEGER PRIMARY KEY,id TEXT,service TEXT);
CREATE TABLE chat(ROWID INTEGER PRIMARY KEY,guid TEXT,chat_identifier TEXT,display_name TEXT,service_name TEXT);
CREATE TABLE chat_handle_join(chat_id INT,handle_id INT);
CREATE TABLE chat_message_join(chat_id INT,message_id INT);
CREATE TABLE message(ROWID INTEGER PRIMARY KEY,guid TEXT,text TEXT,attributedBody BLOB,handle_id INT,date INT,date_read INT,date_delivered INT,
  is_from_me INT,service TEXT,cache_has_attachments INT,associated_message_type INT,item_type INT,date_retracted INT,date_edited INT,other_handle INT,subject TEXT,
  payload_data BLOB);
CREATE TABLE attachment(ROWID INTEGER PRIMARY KEY,guid TEXT,filename TEXT,mime_type TEXT,transfer_name TEXT,total_bytes INT);
CREATE TABLE message_attachment_join(message_id INT,attachment_id INT);
''')
people = [(i, '+614%08d' % (10_000_000 + i)) for i in range(1, n_people + 1)]
c.executemany('INSERT INTO handle VALUES(?,?,?)', [(i, num, 'iMessage') for i, num in people])
c.executemany('INSERT INTO chat VALUES(?,?,?,?,?)', [(i, 'iMessage;-;' + num, num, '', 'iMessage') for i, num in people])
c.executemany('INSERT INTO chat_handle_join VALUES(?,?)', [(i, i) for i, _ in people])

# A few people account for most messages, as on a real phone.
weights = [1.0 / (i ** 1.1) for i in range(1, n_people + 1)]
filler = os.urandom(1400)
t0 = 1_500_000_000
batch, joins = [], []
chats = random.choices(range(1, n_people + 1), weights=weights, k=n_msgs)
for i in range(1, n_msgs + 1):
    chat = chats[i - 1]
    me = random.random() < 0.45
    text = sentence()
    only_archived = random.random() < 0.16   # newer systems keep the text only in attributedBody for some messages
    batch.append((i, 'GUID-%08d' % i, None if only_archived else text, attributed(text), 0 if me else chat, ns(t0 + i * 1000), 0, 0,
                  1 if me else 0, 'iMessage', 0, 0, 0, 0, 0, 0, None, filler))
    joins.append((chat, i))
    if len(batch) == 5000:
        c.executemany('INSERT INTO message VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', batch)
        c.executemany('INSERT INTO chat_message_join VALUES(?,?)', joins)
        batch, joins = [], []
if batch:
    c.executemany('INSERT INTO message VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', batch)
    c.executemany('INSERT INTO chat_message_join VALUES(?,?)', joins)
c.commit()
c.close()
print('%s: %.0f MB, %d messages, %d conversations' % (out, os.path.getsize(out) / 1048576, n_msgs, n_people))
