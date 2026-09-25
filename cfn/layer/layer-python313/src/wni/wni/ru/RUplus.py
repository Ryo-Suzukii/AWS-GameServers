#!/usr/bin/env python3
#  -*- coding: utf-8 -*-

#
# Copyright (c) 2023, Weathernews, Inc.
#

import logging
logger = logging.getLogger('RUplus')
import io

from . import RU

#
#   add toObject method to RU.load
#
def toObject(this, timedecode = False):
    if this.is_array():
        robj = []
        for object in this.value:
            robj.append(object.toObject(timedecode))
    elif this.is_struct():
        if timedecode and this.is_time():
            robj = this.get_time().timestamp()
        else:
            robj = {}
            for object in this:
                name = object.name
                robj[name] = object.toObject(timedecode)
    else:
        robj = this.value
    return robj
setattr(RU.Type, "toObject", toObject)

def RU2Obj(self, source, strict = True):
    "read the Reusable and convert to JSONable dictionary"
    if self.header is None:
        self.header = RU.Header()
    if type(source) == bytes:
        content = memoryview(source)
    else:
        content = memoryview(source.read())

    io_obj = io.BytesIO(content)
    self.header.load(io_obj, strict)
    data_size = self.header["data_size"]
    offset = io_obj.tell()
    data_part = content[offset:]
    if len(data_part) != data_size:
        raise RuntimeError("unexpected EOF")
    compress_type = self.header["compress_type"]
    if compress_type is not None and compress_type != "":
        if compress_type == "gzip":
            import gzip

            compressed_data_part = data_part
            data_part = gzip.decompress(compressed_data_part)
        elif compress_type == "bzip2":
            import bz2

            compressed_data_part = data_part
            data_part = bz2.decompress(compressed_data_part)
        else:
            raise RuntimeError("no support compress_type %s" %
                            compress_type)

    body_io = io.BytesIO(data_part)
    parser = RU.FormatParser()
    self.root, size_members = parser.parse(self.header["format"])
    self.level = 0
    self.size_members = {}
    for name in size_members.keys():
        self.size_members[name] = {}

    obj = self.root.ru2obj(self, body_io)

    return obj

def scalar2Obj(self, ru, body_io, _):
    "read simple obj"
    self.read(ru, body_io)
    return self.value

def array2Obj(self, ru, body_io, _):
    "read each element and build JSONalbe array"
    obj = []
    items = self.size
    if items == None:
        while True:
            try:
                item = self.member.ru2obj(ru, body_io, obj)
                obj.append(item)
            except:
                break
    else:
        if type(items) is str:
            items = ru._get_array_size(items)
        for _ in range(items):
            item = self.member.ru2obj(ru, body_io, obj)
            obj.append(item)
    return obj

import struct
class Pack:
    def __init__(self, ru, kvlist):
        formats = "!"
        totalsize = 0
        arraysizekeys = []
        keylist = []
        for k, v in kvlist:
            formats += v.format[-1]
            totalsize +=v.size
            if k in ru.size_members:
                arraysizekeys.append(k)
            keylist.append(k)
        if totalsize != struct.calcsize(formats):
            raise RuntimeError("scan format error")
        self.size = totalsize
        self.arraysizekeys = arraysizekeys
        self.keylist = keylist
        self.format = formats

    def ru2obj(self, ru, bodyio, obj):
        buf = bodyio.read(self.size)
        if len(buf) != self.size:
            raise RuntimeError
        valuelist = zip(
            self.keylist,
            struct.unpack(self.format, buf)
        )
        for k, v in valuelist:
            obj[k] = v
        for k in self.arraysizekeys:
            ru._set_array_size(k, obj[k])
        return None

def struct2Obj(self, ru, body_io, targetobj = None):
    "read each element and build JSONalbe dictionary"
    if targetobj != None:
        ru._enter_struct()
    obj = {}
    try:
        kvlist = self.kvlist
    except:
        keylist = []
        for item in self.members:
            for k,v in self.member_by_name.items():
                if v == item:
                    keylist.append(k)
                    break
                k = None
                v = None
            if k is None:
                raise NameError
        kvlist = []
        pkvlist = []
        for k in keylist:
            v = self.member_by_name[k]
            if v.is_float() or v.is_integer():
                pkvlist.append((k, v))
                continue
            if pkvlist:
                kvlist.append(('_packed', Pack(ru, pkvlist)))
                pkvlist.clear()
            kvlist.append((k, v))
        if pkvlist:
            kvlist.append(('_packed', Pack(ru, pkvlist)))
        self.kvlist = kvlist
    for itemname,item in kvlist:
        rv = item.ru2obj(ru, body_io, obj)
        if rv is None:
            continue
        obj[itemname] = rv
    if targetobj != None:
        ru._leave_struct()
    return obj

# patch to original RU classes
setattr(RU.RU, "ru2obj", RU2Obj)
setattr(RU.Type, "ru2obj", scalar2Obj)
setattr(RU.ArrayType, "ru2obj", array2Obj)
setattr(RU.StructType, "ru2obj", struct2Obj)

if __name__ == "__main__":
    import argparse
    import logging.handlers
    import os
    import sys
    import json
    import glob

    parser = argparse.ArgumentParser()
    parser.add_argument('-v', '--verbose', action='count', default=0)
    parser.add_argument('-l', '--logfile', type=str)
    parser.add_argument(
        '--logformat',
        type=str,
        default='%(asctime)s %(levelname)s %(message)s',
    )
    parser.add_argument('--logsize', type=int, default=1024*1024)
    parser.add_argument('--rotation', type=int, default=8)
    parser.add_argument('-n','--noturbo', action='store_true')
    parser.add_argument('--nooutput', action='store_true')
    parser.add_argument('--profile', action='store_true')
    parser.add_argument('--tracemalloc', action='store_true')
    parser.add_argument('-t', '--trace', action='store_true')
    parser.add_argument('-o', '--output', type=argparse.FileType('w'), default=sys.stdout)
    parser.add_argument('input', nargs='*', type=str)
    opt = parser.parse_args()

    if opt.logfile:
        handler = logging.handlers.RotatingFileHandler(
            os.path.expanduser('~/logs/' + opt.logfile),
            maxBytes = opt.logsize,
            backupCount = opt.rotation
        )
        optionhandlers = [ handler ]
    else:
        optionhandlers = None

    logging.basicConfig(
        level = 'INFO',
        format=opt.logformat,
        handlers = optionhandlers
    )

    if opt.verbose:
        logger.setLevel(logging.DEBUG)
    else:
        logger.setLevel(logging.INFO)

    def profile_main():
        with open("/tmp/profile.json", "rb") as fp:
            ru = RU.RU()
            ru.set_encoding('STR', "utf_8")
            root = ru.load(fp)
            root.toObject()
        return
    def profile_turbo():
        with open("/tmp/profile.json", "rb") as fp:
            ru = RU.RU()
            ru.set_encoding('STR', "utf_8")
            ru.ru2obj(fp)
        return

    if opt.profile:
        import cProfile
        testfunc = 'profile_main' if opt.noturbo else 'profile_turbo'
        print("start "+testfunc)
        cProfile.run(testfunc +'()', sort='tottime')
        os._exit(0)

    if opt.tracemalloc:
        import tracemalloc
        print("start malloc")
        tracemalloc.start()
        if opt.noturbo:
            profile_main()
        else:
            profile_turbo()
        snapshot = tracemalloc.take_snapshot()
        top_stats = snapshot.statistics('lineno')
        print("TOP10")
        for stat in top_stats[:10]:
            print(stat)
        os._exit(0)

    filenames = []
    if not opt.input:
        opt.input = ['-']
    for inputs in opt.input:
        def iter(filename):
            if filename == '-':
                yield filename
            else:
                filenames = glob.glob(filename)
                for filename in filenames:
                    yield filename
        for filename in iter(inputs):
            filenames.append(filename)
    for filename in filenames:
        if filename == '-':
            fp = sys.stdin.buffer
        else:
            fp = open(filename, "rb")
        with fp:
            ru = RU.RU()
            ru.set_encoding("STR", "utf_8")
            logger.debug("start decode RU")
            if opt.noturbo:
                root = ru.load(fp)
                logger.debug("end RU load")
                jobj = root.toObject()
            else:
                jobj = ru.ru2obj(fp)
            logger.debug("end decode to Object")
        if opt.nooutput:
            print("skip output", file=opt.output)
        else:
            json.dump(jobj, opt.output)
        logger.debug("end post process")

