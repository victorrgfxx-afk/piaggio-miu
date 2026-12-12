# Teste pe PC pentru logica de protocol a firmware-ului Piaggio MIU (fara ESP32, fara scuter).
FW := ../../firmware/PiaggioMIU
CXX ?= g++
CXXFLAGS ?= -std=c++17 -O1 -g -Wall -Wextra -Wno-unused-parameter -fsanitize=address,undefined -fno-omit-frame-pointer
SRC := test_main.cpp $(FW)/kline.cpp $(FW)/ecusim.cpp $(FW)/diag.cpp $(FW)/transport.cpp

all: run

test_host: $(SRC) fakes.h $(wildcard $(FW)/*.h)
	$(CXX) $(CXXFLAGS) -I$(FW) -I. -o $@ $(SRC)

run: test_host
	./test_host

clean:
	rm -f test_host

.PHONY: all run clean
