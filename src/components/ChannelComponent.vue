<template>
  <div class="container mt-4">
    <div class="row">
      <!-- Left Column - Activity Group -->
      <div class="col-md-6">
        <div class="card">
          <div class="card-header">
            <h5 class="card-title">{{ store.activityGroup?.name || 'No Group Selected' }}</h5>
          </div>
          <div class="card-body">
            <ul class="list-group" v-if="store.activityGroup?.activities">
              <li class="list-group-item" v-for="activity in store.activityGroup.activities" :key="activity.id">
                {{ activity.name }}
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div class="col-md-6">

        <div class="card" v-if="props.peerName">
          <div class="card-header">
            <h5 class="card-title">Connections</h5>
          </div>
          <div class="card-body">
            <ul class="list-group mb-3">
              <li v-for="connection in store.connections" :key="connection.id"
                  class="list-group-item">
                <div class="d-flex justify-content-between align-items-center mb-3">
                  <span>{{ connection.remotePearName }}</span>
                  <button
                      v-if="connection.status === ConnectionStatus.connected"
                      @click="sendActivityData(connection)"
                      class="btn btn-sm btn-primary mx-2">
                    Send Activities
                  </button>
                  <span class="badge"
                        :class="{'bg-success': connection.status === ConnectionStatus.connected, 'bg-warning': connection.status !== ConnectionStatus.connected}">
                  {{ connection.status }}
                </span>
                </div>
                <div v-if="connection.status !== ConnectionStatus.connected" class="connection-details">
                  <div
                      v-if="connection.status === ConnectionStatus.accepted || connection.status === ConnectionStatus.answered"
                      class="text-center">

                    <div class="d-flex align-items-center">
                      <span :ref="`answerSignal_${connection.id}`"
                            class="w-100 text-break text-truncate"
                            v-once
                            @vue:mounted="generateAnswer(connection, $refs[`answerSignal_${connection.id}`][0])"
                      ></span>
                      <button class="btn btn-sm btn-secondary ms-2"
                              @click="copyToClipboard($refs[`answerSignal_${connection.id}`][0])">
                        Copy
                      </button>
                    </div>
                    <p class="mt-2">Return this answer data to complete connection</p>
                  </div>

                  <div
                      v-if="(connection.status === ConnectionStatus.new || connection.status === ConnectionStatus.connecting) "
                      class="text-center">                   
                    <p class="mt-2">Oppen for connection</p>
                  </div>
                </div>
              </li>
            </ul>

            <button v-if="store.activityGroup" class="btn btn-primary mb-3" @click="startNewConnection">
              Start New Connection
            </button>

            <div class="input-group">
              <input type="text" class="form-control" v-model="connectionOffer" placeholder="Enter connection offer">
              <button class="btn btn-success" @click="acceptConnectionOffer(connectionOffer)">
                Accept Offer
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">

import { watch } from "vue";
import {ref} from 'vue';
import {defineStore} from 'pinia';
import {Channel} from "@/services/Channel";
import {ActivityGroup} from "@/services/ActivityGroup";
import {Connection} from "@/services/Connection";
import {ConnectionStatus} from "@/services/ConnectionStatus.ts";
import { SignalingClient } from "@/services/SignallingClient.ts";

const props = defineProps<{
  peerName: string
}>()


const connectionOffer = ref('');
const currentChannel = ref<Channel | null>(null);

const signaling = new SignalingClient("wss://pebsg4v5yk.execute-api.eu-central-1.amazonaws.com/production");

watch(
  () => props.peerName,
  (newName) => {
    if (newName && newName.trim() !== "" && newName.length > 3)  {
      if (!signaling.isConnected()) {
        signaling.connect(newName);      
      }
    }
  },
  { immediate: true } // run once if peerName is already defined
);


const channelStore = defineStore('channel', {
  state: () => ({
    activityGroup: null as ActivityGroup | null,
    connections: {} as Record<string, Connection>,
  }),
  actions: {
    async saveConnection(connection: Connection) {
      connection.onMessageReceived = async (e) => {
        try {
          const message = JSON.parse(e.data);

          console.log('Received message:', message);

        } catch (error) {
          console.error('Error processing received message:', error);
        }
      }
      this.connections = {...this.connections, [connection.id]: connection};

      currentChannel.value?.addOrUpdateConnection(connection);
    },
  }
})

const store = channelStore();

const setChannel = async (channel: Channel, activityGroup: ActivityGroup )  => {
  store.activityGroup = activityGroup;
  store.connections = {};
  for (const connection of channel.connections) {
    await store.saveConnection(connection);
  }
  currentChannel.value = channel;
}

defineExpose({
  setChannel
})

signaling.onMessage(async (msg) => {
  if (msg.type === "offer") {
    console.log("Received offer:", msg);

    const connection = new Connection(props.peerName);
    await connection.setOffer(msg.offer);
    const answer = await connection.createAnswer();

    signaling.send({
      type: "answer",
      target: msg.from,
      from: props.peerName,
      answer,
    });

    await store.saveConnection(connection);
  }

  if (msg.type === "answer") {
    const connection = store.connections[msg.from];
    if (connection) {
      await connection.acceptAnswer(msg.answer);
    }
  }

  if (msg.type === "candidate") {
    const connection = store.connections[msg.from];
    if (connection) {
      await connection.addIceCandidate(msg.candidate);
    }
  }
});



async function startNewConnection() {
  console.log('Starting new connection as ' + props.peerName);
  const connection = new Connection(props.peerName);
  // update
  connection.onStatusChange = async () => {
    await store.saveConnection(connection);
  };

  const offerSignal = await connection.createOfferSignal();
  
  signaling.send({
    action: "sendMesasge",
    type: "offer",
    offer: offerSignal,
  });

  await store.saveConnection(connection);
}


const generateAnswer = async (connection: Connection, signalDataElement: HTMLElement) => {
  const answer = await connection.createAnswer();
  await store.saveConnection(connection);


  signaling.send({
    type: "answer",
    answer,
    from: props.peerName,
  });
};

const copyToClipboard = async (element: HTMLElement) => {
  if (element && element.innerHTML) {
    await navigator.clipboard.writeText(element.innerHTML);
  }
};

const acceptAnswer = async (connection: Connection, answerData: string) => {

  if (!answerData) {
    return;
  }

  try {
    await connection.acceptAnswer(answerData);
    await store.saveConnection(connection);
  } catch (error) {
    console.error('Error accepting answer:', error);
  }
};

const sendActivityData = (connection: Connection) => {

  const data = JSON.stringify({
    type: 'groupSetupSync',
    payload: store.activityGroup
  });

  connection.sendData(data).then(() => {
    console.log('Sent activity data:', data);
  }).catch((error) => {
    console.error('Failed to send activity data:', error);
  });

};

async function acceptConnectionOffer(offerData: string) {
  if (!offerData) return;

  const offer = JSON.parse(atob(offerData));

  const connection = new Connection(props.peerName);
  connection.onStatusChange = () => {
    store.saveConnection(connection);
  };

  connection.setOffer(offer.offerSignal).then(async () => {

    store.activityGroup = offer.group;

    await store.saveConnection(connection);
  });

}

</script>
<style scoped>
.text-truncate {
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>